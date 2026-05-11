"""Извлекает текст из ВКР.docx → ВКР.txt. Используется только для контекста при написании, не входит в прототип."""
import zipfile
import xml.etree.ElementTree as ET
import sys

def extract(docx_path, output_path):
    with zipfile.ZipFile(docx_path, 'r') as z:
        with z.open('word/document.xml') as f:
            tree = ET.parse(f)
            root = tree.getroot()
    paragraphs = []
    for para in root.iter('{http://schemas.openxmlformats.org/wordprocessingml/2006/main}p'):
        texts = []
        for elem in para.iter():
            tag = elem.tag.split('}')[-1]
            if tag == 't' and elem.text:
                texts.append(elem.text)
            elif tag == 'tab':
                texts.append('\t')
            elif tag == 'br':
                texts.append('\n')
        paragraphs.append(''.join(texts))
    text = '\n'.join(paragraphs)
    with open(output_path, 'w', encoding='utf-8') as out:
        out.write(text)
    print(f"Extracted {len(paragraphs)} paragraphs, {len(text)} characters")

if __name__ == '__main__':
    src = sys.argv[1] if len(sys.argv) > 1 else r'd:\Vintana\ВКР.docx'
    dst = sys.argv[2] if len(sys.argv) > 2 else r'd:\Vintana\ВКР.txt'
    extract(src, dst)
