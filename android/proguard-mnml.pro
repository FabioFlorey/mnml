# Experimental only. Keep the application and Chaquopy reflective boundary.
-keep class local.pea.preview.** { *; }
-keep class com.chaquo.python.** { *; }
-keepclasseswithmembers,includedescriptorclasses class * {
    native <methods>;
}
-keepclassmembers class * {
    @android.webkit.JavascriptInterface <methods>;
}
# Provider lookup is partly reflective; retain cryptographic implementations.
-keep class org.bouncycastle.** { *; }
-keepattributes Signature,InnerClasses,EnclosingMethod,*Annotation*
