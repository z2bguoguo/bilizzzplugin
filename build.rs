use std::{env, path::PathBuf};
fn main() {
    println!("cargo:rerun-if-changed=src/cv.cpp");
    println!("cargo:rerun-if-changed=src/ocr.hpp");
    println!("cargo:rerun-if-env-changed=CV_ROOT");
    if env::var("HOST").unwrap() != env::var("TARGET").unwrap() {
        return;
    } // cross-target cargo check only
    let root = PathBuf::from(env::var("CV_ROOT").unwrap_or("/usr".into()));
    let mut build = cc::Build::new();
    build.cpp(true).file("src/cv.cpp");
    if cfg!(windows) {
        build
            .include(root.join("include"))
            .flag("/EHsc")
            .flag("/std:c++17");
        println!(
            "cargo:rustc-link-search=native={}",
            root.join("x64/vc16/lib").display()
        );
        println!("cargo:rustc-link-lib=opencv_world4110");
    } else {
        build
            .include(root.join("include/opencv4"))
            .include(root.join("include/x86_64-linux-gnu/opencv4"))
            .flag("-std=c++17");
        println!(
            "cargo:rustc-link-search=native={}",
            root.join("lib/x86_64-linux-gnu").display()
        );
        for lib in [
            "opencv_videoio",
            "opencv_imgcodecs",
            "opencv_imgproc",
            "opencv_core",
        ] {
            println!("cargo:rustc-link-lib={lib}");
        }
    }
    build.compile("barcv");
}
