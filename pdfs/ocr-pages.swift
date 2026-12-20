// ocr-pages.swift — OCR chosen pages of a PDF with macOS's built-in Vision
// framework, for scanned books whose PDFs carry no usable text layer.
//
//   swiftc -O ocr-pages.swift -o ocr-pages      (once)
//   ./ocr-pages book.pdf 1-317 > book.ocr.json   (pages are 1-based; "all" works)
//
// extract.py calls this automatically on macOS for pages with almost no text
// or garbled glyphs, and caches the result next to the PDF as <name>.ocr.json
// ({"<page>": "<text>"}), so other platforms reuse the committed cache.
// No dependencies beyond the OS.
import Foundation
import PDFKit
import Vision

let args = CommandLine.arguments
guard args.count >= 3, let doc = PDFDocument(url: URL(fileURLWithPath: args[1])) else {
    FileHandle.standardError.write("usage: ocr-pages <file.pdf> <pages: all | 1-5,9>\n".data(using: .utf8)!)
    exit(2)
}

var pages: [Int] = []
if args[2] == "all" {
    pages = Array(1...doc.pageCount)
} else {
    for part in args[2].split(separator: ",") {
        let ends = part.split(separator: "-").compactMap { Int($0) }
        if ends.count == 2 { pages += Array(ends[0]...ends[1]) } else if let p = ends.first { pages.append(p) }
    }
}

var out: [String: String] = [:]
for p in pages where p >= 1 && p <= doc.pageCount {
    guard let page = doc.page(at: p - 1) else { continue }
    let box = page.bounds(for: .mediaBox)
    // ~180 dpi for a letter page — enough for small print — but capped so a
    // poster-sized chart page doesn't render a multi-GB bitmap.
    let scale: CGFloat = min(2.5, 3000 / max(box.width, box.height))
    let size = CGSize(width: box.width * scale, height: box.height * scale)
    let img = page.thumbnail(of: size, for: .mediaBox)
    guard let cg = img.cgImage(forProposedRect: nil, context: nil, hints: nil) else { continue }

    let req = VNRecognizeTextRequest()
    req.recognitionLevel = .accurate
    req.usesLanguageCorrection = true
    try? VNImageRequestHandler(cgImage: cg).perform([req])
    // Vision returns lines top-to-bottom per column well enough for retrieval.
    let lines = (req.results ?? []).compactMap { $0.topCandidates(1).first?.string }
    out[String(p)] = lines.joined(separator: "\n")
    FileHandle.standardError.write("\r  OCR page \(p)/\(doc.pageCount)".data(using: .utf8)!)
}
FileHandle.standardError.write("\n".data(using: .utf8)!)
let data = try JSONSerialization.data(withJSONObject: out, options: [.sortedKeys])
FileHandle.standardOutput.write(data)
