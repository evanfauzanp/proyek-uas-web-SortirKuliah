#!/usr/bin/env python3
"""Membuat foto contoh bertulisan (slide sintetis) untuk mencoba fitur AI.
Jalankan dari folder proyek:  python3 alat/buat-contoh-foto-ai.py
Butuh: pip install pillow"""
import os
from PIL import Image, ImageDraw, ImageFont
from PIL.Image import Exif

KELUAR = os.path.join(os.path.dirname(__file__), '..', 'contoh-foto-ai')
FB = '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'
FR = '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf'
os.makedirs(KELUAR, exist_ok=True)

def tuang(w):
    return tuple(int(c + (255 - c) * 0.8) for c in w)

def slide(nama, judul, butir, waktu=None, biru=(45, 90, 170)):
    im = Image.new('RGB', (1200, 900), 'white')
    d = ImageDraw.Draw(im)
    y = 60
    if judul:
        d.rectangle([0, 0, 1200, 170], fill=tuang(biru))
        d.text((60, 45), judul, font=ImageFont.truetype(FB, 58), fill=(20, 30, 70))
        y = 230
    f = ImageFont.truetype(FR, 36)
    for b in butir:
        d.ellipse([70, y + 12, 90, y + 32], fill=biru)
        d.text((120, y), b, font=f, fill=(40, 40, 40))
        y += 96
    exif = None
    if waktu:
        exif = Exif()
        exif[306] = waktu
        exif.get_ifd(0x8769)[36867] = waktu
        exif.get_ifd(0x8769)[36868] = waktu
        exif[271] = 'Contoh'
        exif[272] = 'Ponsel Mahasiswa'
    ext = nama.lower().rsplit('.', 1)[-1]
    jalur = os.path.join(KELUAR, nama)
    if ext == 'png':
        im.save(jalur)
    else:
        im.save(jalur, 'JPEG', quality=90, exif=exif.tobytes() if exif else b'')

def swafoto(nama, waktu):
    im = Image.new('RGB', (1200, 900), (214, 190, 170))
    d = ImageDraw.Draw(im)
    d.ellipse([400, 150, 800, 600], fill=(236, 204, 178))
    d.ellipse([480, 300, 520, 340], fill=(40, 30, 30)); d.ellipse([680, 300, 720, 340], fill=(40, 30, 30))
    d.arc([500, 380, 700, 520], 10, 170, fill=(120, 50, 50), width=8)
    d.rectangle([300, 600, 900, 900], fill=(70, 100, 150))
    exif = Exif(); exif[306] = waktu
    exif.get_ifd(0x8769)[36867] = waktu
    im.save(os.path.join(KELUAR, nama), 'JPEG', quality=90, exif=exif.tobytes())

# Computational Thinking, Senin 12 Okt 2026 (minggu ke-6)
slide('IMG_20261012_074510.jpg', 'Dekomposisi', ['Memecah masalah besar menjadi bagian kecil', 'Setiap bagian lebih mudah diselesaikan', 'Contoh: membuat aplikasi absensi'], '2026:10:12 07:45:10')
slide('IMG_20261012_083022.jpg', 'Abstraksi', ['Fokus pada informasi yang penting', 'Abaikan detail yang tidak diperlukan', 'Menyusun model dari masalah'], '2026:10:12 08:30:22')
slide('IMG_20261012_090015.jpg', None, ['Contoh abstraksi: peta jalur bus', 'Hanya menampilkan halte dan rute', 'Tanpa gambar gedung dan pohon'], '2026:10:12 09:00:15')
swafoto('IMG_20261012_080500.jpg', '2026:10:12 08:05:00')
slide('Screenshot_20261012-083512_Chrome.png', 'Pengenalan Pola', ['Mencari kesamaan dan pola pada masalah', 'Pola dipakai ulang untuk masalah baru'])
# Pancasila, Senin 12 Okt, 09.30
slide('IMG_20261012_093500.jpg', 'Sila Pertama Pancasila', ['Ketuhanan Yang Maha Esa', 'Nilai ideologi dan konstitusi negara', 'Pancasila sebagai dasar negara'], '2026:10:12 09:35:00', biru=(150, 40, 60))
# Matematika Dasar, Rabu 14 Okt, 10.30
slide('IMG_20261014_103500.jpg', 'Himpunan dan Operasi Himpunan', ['Himpunan bagian dan relasi', 'Gabungan: A U B = {x | x di A atau x di B}', 'f(x) = 2x + 1'], '2026:10:14 10:35:00', biru=(30, 120, 90))
# Algoritma dan Pemrograman, Rabu 14 Okt
slide('IMG_20261014_133500.jpg', 'Percabangan if else', ['Kondisi menentukan alur program', 'if nilai >= 70 maka lulus', 'Variabel dan tipe data integer'], '2026:10:14 13:35:00', biru=(90, 60, 150))
# Anomali isi: waktunya Algoritma, isinya Fiqih
slide('IMG_20261014_141500.jpg', 'Thaharah: Wudhu dan Tayamum', ['Rukun wudhu dan hadas', 'Tayamum sebagai pengganti wudhu', 'Hukum fiqih ibadah shalat'], '2026:10:14 14:15:00', biru=(120, 100, 30))
# Kiriman WhatsApp tanpa waktu, isinya pemrograman
slide('IMG-20261015-WA0021.jpg', 'Perulangan for dan while', ['Loop mengulang perintah program', 'Algoritma dan pemrograman dasar', 'Variabel counter dan kondisi'], None, biru=(90, 60, 150))
print('selesai')
