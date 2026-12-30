use std::path::PathBuf;

fn main() {
    println!("cargo:rerun-if-changed=c_src/igraph_shim.c");

    if std::env::var("CARGO_FEATURE_IGRAPH").is_err() {
        return;
    }

    let igraph_prefix = std::env::var("IGRAPH_PREFIX")
        .map(PathBuf::from)
        .unwrap_or_else(|_| PathBuf::from("/opt/homebrew/opt/igraph"));

    let include_dir = igraph_prefix.join("include");
    let lib_dir = igraph_prefix.join("lib");

    cc::Build::new()
        .file("c_src/igraph_shim.c")
        .include(&include_dir)
        .flag_if_supported("-O3")
        .compile("igraph_shim");

    println!("cargo:rustc-link-search=native={}", lib_dir.display());
    println!("cargo:rustc-link-lib=dylib=igraph");
    println!("cargo:rustc-link-arg=-Wl,-rpath,{}", lib_dir.display());
}
