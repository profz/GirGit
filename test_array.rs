use serde::{Serialize, Deserialize};

#[derive(Serialize, Deserialize)]
struct Test {
    file_name: [u8; 64],
}

fn main() {
    let t = Test { file_name: [1; 64] };
    let s = serde_json::to_string(&t).unwrap();
    println!("{s}");
}
