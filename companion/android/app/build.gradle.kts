import org.gradle.api.GradleException
import org.jetbrains.kotlin.gradle.dsl.JvmTarget

plugins {
    alias(libs.plugins.android.application)
    alias(libs.plugins.kotlin.android)
    alias(libs.plugins.kotlin.compose)
}

val appVersionCode: Int =
    (providers.gradleProperty("versionCode").orNull ?: System.getenv("ANDROID_VERSION_CODE"))
        ?.trim()
        ?.takeIf { it.isNotEmpty() }
        ?.let { raw ->
            val parsed = raw.toIntOrNull()
                ?: throw GradleException("versionCode must be a positive integer, got '$raw'.")
            if (parsed !in 1..2_100_000_000) {
                throw GradleException("versionCode must be in 1..2100000000, got $parsed.")
            }
            parsed
        } ?: 1

val appVersionName: String =
    (providers.gradleProperty("versionName").orNull ?: System.getenv("ANDROID_VERSION_NAME"))
        ?.trim()
        ?.takeIf { it.isNotEmpty() }
        ?: "0.1.0"

val releaseKeystorePath: String? =
    System.getenv("ANDROID_KEYSTORE_PATH")?.trim()?.takeIf { it.isNotEmpty() }
val releaseKeystorePassword: String? = System.getenv("ANDROID_KEYSTORE_PASSWORD")
val releaseKeyAlias: String? =
    System.getenv("ANDROID_KEY_ALIAS")?.trim()?.takeIf { it.isNotEmpty() }
val releaseKeyPassword: String? = System.getenv("ANDROID_KEY_PASSWORD")
val hasAnyReleaseSigningInput: Boolean =
    releaseKeystorePath != null ||
        !releaseKeystorePassword.isNullOrEmpty() ||
        releaseKeyAlias != null ||
        !releaseKeyPassword.isNullOrEmpty()

android {
    namespace = "com.geezsquad.healthcompanion"
    compileSdk = 36

    defaultConfig {
        applicationId = "com.geezsquad.healthcompanion"
        // Required by androidx.health.connect:connect-client:1.1.0; also gives native java.time.
        minSdk = 26
        targetSdk = 36
        versionCode = appVersionCode
        versionName = appVersionName
        testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"
    }

    signingConfigs {
        if (hasAnyReleaseSigningInput) {
            val missing = buildList {
                if (releaseKeystorePath == null) add("ANDROID_KEYSTORE_PATH")
                if (releaseKeystorePassword.isNullOrEmpty()) add("ANDROID_KEYSTORE_PASSWORD")
                if (releaseKeyAlias == null) add("ANDROID_KEY_ALIAS")
                if (releaseKeyPassword.isNullOrEmpty()) add("ANDROID_KEY_PASSWORD")
            }
            if (missing.isNotEmpty()) {
                throw GradleException(
                    "Incomplete Android release signing configuration; missing: ${missing.joinToString(", ")}",
                )
            }
            val keystoreFile = file(requireNotNull(releaseKeystorePath))
            if (!keystoreFile.isFile) {
                throw GradleException("ANDROID_KEYSTORE_PATH does not point to an existing file.")
            }
            create("release") {
                storeFile = keystoreFile
                storePassword = releaseKeystorePassword
                keyAlias = releaseKeyAlias
                keyPassword = releaseKeyPassword
            }
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            if (hasAnyReleaseSigningInput) {
                signingConfig = signingConfigs.getByName("release")
            }
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro",
            )
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    buildFeatures {
        compose = true
    }

    packaging {
        resources {
            excludes += "/META-INF/{AL2.0,LGPL2.1}"
        }
    }
}

kotlin {
    compilerOptions {
        jvmTarget.set(JvmTarget.JVM_17)
    }
}

dependencies {
    implementation(libs.androidx.core.ktx)
    implementation(libs.androidx.activity.compose)
    implementation(libs.androidx.lifecycle.runtime.ktx)
    implementation(libs.androidx.lifecycle.runtime.compose)
    implementation(libs.androidx.lifecycle.viewmodel.compose)
    implementation(platform(libs.androidx.compose.bom))
    implementation(libs.androidx.compose.ui)
    implementation(libs.androidx.compose.ui.graphics)
    implementation(libs.androidx.compose.ui.tooling.preview)
    implementation(libs.androidx.compose.material3)
    implementation(libs.androidx.health.connect.client)
    implementation(libs.androidx.work.runtime)
    implementation(libs.kotlinx.coroutines.android)

    debugImplementation(libs.androidx.compose.ui.tooling)

    testImplementation(libs.junit)
}
