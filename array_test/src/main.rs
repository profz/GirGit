use serde::{Serialize, Deserialize};

fn main() {
    // Test various array sizes
    let sizes = [4usize, 10usize, 32usize, 48usize, 63usize, 64usize, 65usize];
    for &size in &sizes {
        let arr = [1u8; size];
        let s = serde_json::to_string(&arr);
        match s {
            Ok(_) => println!("Size {} OK", size),
            Err(e) => println!("Size {} Error: {}", size, e),
        }
    }
}
