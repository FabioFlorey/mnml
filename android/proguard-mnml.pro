# Experimental only. Keep the application and Chaquopy reflective boundary.
-keep class local.pea.preview.** { *; }
-keep class com.chaquo.python.** { *; }
# Sherpa JNI reads Kotlin configuration fields by name.
-keep class com.k2fsa.sherpa.onnx.** { *; }
-keepclasseswithmembers,includedescriptorclasses class * {
    native <methods>;
}
-keepclassmembers class * {
    @android.webkit.JavascriptInterface <methods>;
}
# Provider lookup is partly reflective; retain cryptographic implementations.
-keep class org.bouncycastle.** { *; }
-keepattributes Signature,InnerClasses,EnclosingMethod,*Annotation*
