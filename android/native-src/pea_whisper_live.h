// PEA's private stdin/stdout PCM protocol. Included in the pinned whisper-cli.
#include <cstdint>
#include <memory>
#include <iostream>

// Private hook applied to the pinned source by build-native.sh.
extern "C" void whisper_pea_set_audio_ctx(whisper_context * ctx, int size);

namespace pea_live {
constexpr size_t rate=16000, frame=2*rate, limit=8*rate, context=rate;
constexpr uint32_t final_bit=1u<<31;

// For continuous speech without a VAD pause, choose a low-energy cut with
// a little look-ahead. Every sample is committed at most once: never decode
// overlapping text and guess whether repeated words were actually spoken.
/** Choose the least-energy cut in the bounded look-ahead window; audio holds pending PCM samples and start is the uncommitted interval. Return the cut sample index. */
static size_t quiet_cut(const std::vector<float> & audio, size_t start) {
    constexpr size_t step=rate/100, radius=rate/100;
    const size_t lo=std::max(start+rate*2,audio.size()-rate*4/5);
    const size_t hi=audio.size()-rate/4;
    if(lo>=hi)return hi;
    double best=1e100;
    size_t chosen=lo;
    for(size_t at=lo;at<=hi;at+=step){
        double power=0;
        for(size_t j=at-radius;j<at+radius;++j)power+=audio[j]*audio[j];
        if(power<best){best=power;chosen=at;}
    }
    return chosen;
}
}

/** Run the private framed PCM protocol with model and VAD paths from argv. Emit length-prefixed UTF-8 results on stdout and return protocol/engine error codes on failure. Retain only uncommitted samples between frames. */
static int pea_live_main(int argc, char ** argv) {
    using namespace pea_live;
    const bool batch=argc==5&&std::string(argv[4])=="--batch";
    const bool dictation=argc==5&&std::string(argv[4])=="--dictation";
    if(argc!=4&&!batch&&!dictation)return 2;
    const size_t max_frame=batch?8*rate:frame;
    const size_t max_phrase=batch?20*rate:dictation?rate*5:limit;
    whisper_log_set([](ggml_log_level,const char *,void *){},nullptr);
    auto cp=whisper_context_default_params();
    cp.use_gpu=false;
    std::unique_ptr<whisper_context,decltype(&whisper_free)> ctx(
        whisper_init_from_file_with_params(argv[2],cp),whisper_free);
    auto vp=whisper_vad_default_context_params();
    vp.use_gpu=false;vp.n_threads=2;
    std::unique_ptr<whisper_vad_context,decltype(&whisper_vad_free)> vad(
        whisper_vad_init_from_file_with_params(argv[3],vp),whisper_vad_free);
    if(!ctx||!vad)return 3;
    auto params=whisper_full_default_params(batch?WHISPER_SAMPLING_BEAM_SEARCH:WHISPER_SAMPLING_GREEDY);
    params.n_threads=dictation?5:4;params.language="auto";params.no_context=false;params.n_max_text_ctx=64;
    // Use timestamp tokens and independent bounded segments in dictation.
    // Short, timestamp-free windows can repeat phrases or split syllables.
    // Saved recordings and recording previews retain their decoding strategy.
    params.no_timestamps=!dictation;
    if(dictation){
        params.single_segment=true;
        params.no_context=true;
        params.n_max_text_ctx=0;
        params.suppress_nst=true;
    }
    params.print_progress=params.print_realtime=params.print_timestamps=params.print_special=false;
    params.temperature_inc=0.0f;params.greedy.best_of=1;params.beam_search.beam_size=3;
    std::vector<float> pending;
    bool finished=false;
    while(true){
        uint32_t header=0;
        if(!std::cin.read(reinterpret_cast<char *>(&header),4))return 0;
        const bool final=(header&final_bit)!=0;
        const uint32_t bytes=header&~final_bit;
        if(finished||bytes>max_frame*2||bytes%2||(!bytes&&!final))return 4;
        std::vector<int16_t> pcm(bytes/2);
        if(bytes&&!std::cin.read(reinterpret_cast<char *>(pcm.data()),bytes))return 4;
        for(auto v:pcm)pending.push_back(v/32768.0f);
        std::string text;
        const size_t real_size=pending.size();
        if(final&&real_size)pending.resize(real_size+rate*6/10,0.f);
        if(real_size){
            auto vparams=whisper_vad_default_params();
            vparams.min_speech_duration_ms=160;
            vparams.min_silence_duration_ms=dictation?400:450;
            vparams.speech_pad_ms=dictation?250:300;
            std::unique_ptr<whisper_vad_segments,decltype(&whisper_vad_free_segments)> segments(
                whisper_vad_segments_from_samples(vad.get(),vparams,pending.data(),pending.size()),whisper_vad_free_segments);
            if(!segments)return 5;
            size_t keep_from=real_size>context?real_size-context:0,processed=0;
            const int count=whisper_vad_segments_n_segments(segments.get());
            for(int i=0;i<count;++i){
                // Pinned VAD timestamps are centiseconds. Decode only the
                // uncommitted sample interval; retain unprocessed look-ahead.
                const size_t a=std::max(processed,std::min(real_size,static_cast<size_t>(whisper_vad_segments_get_segment_t0(segments.get(),i)*160)));
                size_t b=std::min(pending.size(),static_cast<size_t>(whisper_vad_segments_get_segment_t1(segments.get(),i)*160));
                // Saved recordings have look-ahead: join short gaps so words
                // are recognized with their sentence rather than in isolation.
                while(i+1<count){
                    const size_t next=static_cast<size_t>(whisper_vad_segments_get_segment_t0(segments.get(),i+1)*160);
                    const size_t end=std::min(pending.size(),static_cast<size_t>(whisper_vad_segments_get_segment_t1(segments.get(),i+1)*160));
                    if(next>b+(dictation?rate/2:rate)||end-a>max_phrase)break;
                    ++i;b=end;
                }
                if(b<=a)continue;
                const bool open=!final&&b+(dictation?rate/2:rate*3/4)>=real_size;
                if(open&&real_size-a<max_phrase){keep_from=a;break;}
                const size_t end=open?std::min(b,quiet_cut(pending,a)):b;
                if(end<=a)continue;
                const size_t n=end-a;
                params.audio_ctx=std::min(whisper_n_audio_ctx(ctx.get()),std::max(batch?768:dictation?384:512,static_cast<int>((n+319)/320)+(dictation?64:128)));
                if(dictation){
                    // Bound decoding work without clipping normal speech rates.
                    params.max_tokens=std::max(16,static_cast<int>(n*8/rate)+12);
                    whisper_pea_set_audio_ctx(ctx.get(),params.audio_ctx);
                }
                if(whisper_full(ctx.get(),params,pending.data()+a,n)!=0)return 6;
                std::string part;
                for(int j=0;j<whisper_full_n_segments(ctx.get());++j)part+=whisper_full_get_segment_text(ctx.get(),j);
                text+=part;
                if(!part.empty()&&n>=(dictation?rate*3/2:rate*3)&&std::string(params.language)=="auto"){
                    const char * lang=whisper_lang_str(whisper_full_lang_id(ctx.get()));
                    if(lang)params.language=lang;
                }
                processed=std::min(real_size,end);
                keep_from=open?processed:std::max(keep_from,processed);
                if(open)break;
            }
            pending.resize(real_size);
            if(final)pending.clear();
            else pending.erase(pending.begin(),pending.begin()+keep_from);
        }
        finished=final;
        if(text.size()>32768)return 7;
        uint32_t n=static_cast<uint32_t>(text.size());
        std::cout.write(reinterpret_cast<const char *>(&n),4);
        std::cout.write(text.data(),text.size()).flush();
        if(!std::cout)return 8;
    }
}
