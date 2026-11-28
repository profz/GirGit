use serde::{Serialize, Deserialize};
use serde_json;

#[derive(Serialize, Deserialize)]
struct Test {
    file_name: [u8; 32],
}

fn main() {
    let t = Test { file_name: [1; 32] };
    let s = serde_json::to_string(&t).unwrap();
    println!("{s}");
}
