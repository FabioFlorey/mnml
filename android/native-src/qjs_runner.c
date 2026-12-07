/* Restricted QuickJS runner for the bundled yt-dlp EJS challenge scripts.
 * No std/os modules, module loader, filesystem API, network API or process API.
 */
#include "quickjs.h"
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <stdint.h>
#include <time.h>

/** Return monotonic elapsed milliseconds for the execution deadline. */
static int64_t millis(void) {
    struct timespec t;
    clock_gettime(CLOCK_MONOTONIC,&t);
    return (int64_t)t.tv_sec*1000+t.tv_nsec/1000000;
}
/** Return nonzero once the monotonic deadline passed through opaque has expired; QuickJS owns rt. */
static int interrupt(JSRuntime *rt, void *opaque) {
    (void)rt;return millis()>*(int64_t*)opaque;
}
/** Write explicit script log arguments to stdout under the cumulative output bound. Return a QuickJS exception if conversion or the bound fails. */
static JSValue log_message(JSContext *ctx, JSValueConst self,int argc,JSValueConst *argv) {
    (void)self;
    static size_t written=0;
    for(int i=0;i<argc;i++){
        size_t n;const char *s=JS_ToCStringLen(ctx,&n,argv[i]);
        if(!s)return JS_EXCEPTION;
        if(n>4*1024*1024-written){JS_FreeCString(ctx,s);return JS_ThrowRangeError(ctx,"Output limit");}
        if(i)fputc(' ',stdout);
        fwrite(s,1,n,stdout);written+=n;JS_FreeCString(ctx,s);
    }
    fputc('\n',stdout);fflush(stdout);return JS_UNDEFINED;
}
/** Reject all module loads with a QuickJS reference error; return NULL. */
static JSModuleDef *reject_module(JSContext *ctx,const char *name,void *opaque){
    (void)name;(void)opaque;JS_ThrowReferenceError(ctx,"Module imports disabled");return NULL;
}
/** Evaluate the admitted local challenge script with memory, stack, time and output limits; return nonzero for invalid input or evaluation failure. No filesystem/network/process API is installed in JavaScript. */
int main(int argc,char **argv){
    if(argc==2&&(!strcmp(argv[1],"--help")||!strcmp(argv[1],"--version"))){puts("QuickJS version 2026-06-04");return 0;}
    if(argc!=3||strcmp(argv[1],"--script"))return 2;
    FILE *f=fopen(argv[2],"rb");if(!f)return 3;
    if(fseek(f,0,SEEK_END)){fclose(f);return 3;}
    long n=ftell(f);if(n<0||n>16*1024*1024||fseek(f,0,SEEK_SET)){fclose(f);return 3;}
    char *source=malloc((size_t)n+1);if(!source){fclose(f);return 3;}
    if(fread(source,1,n,f)!=(size_t)n){free(source);fclose(f);return 3;}fclose(f);source[n]=0;
    JSRuntime *rt=JS_NewRuntime();if(!rt){free(source);return 4;}
    JS_SetMemoryLimit(rt,128*1024*1024);JS_SetMaxStackSize(rt,2*1024*1024);
    int64_t deadline=millis()+30000;JS_SetInterruptHandler(rt,interrupt,&deadline);
    JS_SetModuleLoaderFunc(rt,NULL,reject_module,NULL);
    JSContext *ctx=JS_NewContext(rt);if(!ctx){JS_FreeRuntime(rt);free(source);return 4;}
    JSValue global=JS_GetGlobalObject(ctx),console=JS_NewObject(ctx);
    JS_SetPropertyStr(ctx,console,"log",JS_NewCFunction(ctx,log_message,"log",1));
    JS_SetPropertyStr(ctx,global,"console",console);
    JS_SetPropertyStr(ctx,global,"print",JS_NewCFunction(ctx,log_message,"print",1));
    JS_FreeValue(ctx,global);
    JSValue value=JS_Eval(ctx,source,n,"challenge.js",JS_EVAL_TYPE_GLOBAL);free(source);
    int failed=JS_IsException(value);JS_FreeValue(ctx,value);
    while(!failed&&JS_IsJobPending(rt)){
        JSContext *jobctx;
        if(millis()>deadline||JS_ExecutePendingJob(rt,&jobctx)<0){failed=1;break;}
    }
    if(failed)fprintf(stderr,"Challenge execution failed\n");
    JS_FreeContext(ctx);JS_FreeRuntime(rt);return failed?5:0;
}
