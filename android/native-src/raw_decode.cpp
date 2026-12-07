// Standalone LibRaw decoder: fixed input/output supplied by the private backend.
#include <libraw/libraw.h>
#include <cstdio>
#include <cstdint>
#include <memory>
/** Decode argv input RAW into an 8-bit RGB PPM at argv output, bounding raw memory and pixel count. Return zero only after a complete output write. */
int main(int argc,char **argv){
    if(argc!=3)return 2;
    // Android's allocator reserves large virtual address ranges; an RLIMIT_AS
    // cap makes valid allocations fail. Bound decoded pixels and raw memory instead.
    auto owner=std::make_unique<LibRaw>();
    LibRaw &raw=*owner;
    raw.imgdata.rawparams.max_raw_memory_mb=256;
    raw.imgdata.params.use_camera_wb=1;
    raw.imgdata.params.output_color=1;
    raw.imgdata.params.output_bps=8;
    raw.imgdata.params.user_qual=3;
    if(raw.open_file(argv[1])!=LIBRAW_SUCCESS)return 3;
    auto valid=[](unsigned w,unsigned h){return w&&h&&w<=16384&&h<=16384&&uint64_t(w)*h<=64000000ull;};
    if(!valid(raw.imgdata.sizes.raw_width,raw.imgdata.sizes.raw_height))return 4;
    if(raw.unpack()!=LIBRAW_SUCCESS||raw.dcraw_process()!=LIBRAW_SUCCESS)return 5;
    int err=0;
    libraw_processed_image_t *img=raw.dcraw_make_mem_image(&err);
    if(!img||err!=LIBRAW_SUCCESS)return 6;
    int code=7;
    if(img->type==LIBRAW_IMAGE_BITMAP&&img->bits==8&&img->colors==3&&valid(img->width,img->height)&&uint64_t(img->width)*img->height*3==img->data_size){
        FILE *out=fopen(argv[2],"wb");
        if(out){fprintf(out,"P6\n%u %u\n255\n",img->width,img->height);size_t n=fwrite(img->data,1,img->data_size,out);int closed=fclose(out);if(n==img->data_size&&closed==0)code=0;}
    }
    LibRaw::dcraw_clear_mem(img);return code;
}
