# Quran Mushaf CDN Asset Pipeline

Pipeline ini memproses raw SVG mushaf menjadi asset statis siap CDN:

- `pages/{page}.svg`: ready SVG dengan `viewBox` final.
- `layouts/{page}.json`: layout ayat untuk tap, bookmark, dan highlight.
- `webp/{page}.webp`: raster WebP high quality untuk first render ringan.
- `manifest.json`: metadata versi asset.

PRD utama ada di `PRD.md`.

## Requirements

- Node.js 24 atau lebih baru.
- macOS Quick Look (`qlmanage`) untuk rasterisasi SVG ke PNG.
- WebP CLI (`cwebp` dan `webpinfo`) untuk encode dan validasi WebP.
- Network access saat raw SVG belum ada di cache `raw/SVG V1.0`.

Project ini tidak butuh dependency npm untuk menjalankan pipeline awal.

## Build

Build semua 604 halaman:

```sh
npm run build:mushaf-assets
```

Output default:

```txt
dist/quran-mushaf/v1/manifest.json
dist/quran-mushaf/v1/pages/001.svg
dist/quran-mushaf/v1/layouts/001.json
```

Generate WebP semua halaman setelah SVG/layout tersedia:

```sh
npm run build:mushaf-webp
```

Output WebP:

```txt
dist/quran-mushaf/v1/webp/001.webp
```

Build WebP halaman tertentu:

```sh
npm run build:mushaf-webp -- --pages=3 --force
```

Build halaman tertentu untuk QA cepat:

```sh
npm run build:mushaf-assets -- --pages=1,2,22,255,582,604
```

Opsi yang tersedia:

```txt
--pages=1,2,604      Build subset halaman.
--pages=1-10         Build range halaman.
--force              Download ulang raw SVG walau cache ada.
--concurrency=4      Jumlah download/proses paralel.
--version=v1         Folder versi output.
--raw-dir=raw/SVG\ V1.0
--dist-dir=dist/quran-mushaf
--no-optimize        Simpan SVG tanpa minify konservatif.
--quality=92         Quality WebP.
--target-long-edge=1800
```

## Validate

Validasi semua asset production:

```sh
npm run validate:mushaf-assets
```

Validasi subset hasil QA:

```sh
npm run validate:mushaf-assets -- --pages=1,2,22,255,582,604 --allow-partial
```

Validator mengecek:

- `manifest.json` valid.
- Jumlah file lengkap untuk build production.
- SVG tidak kosong dan root `viewBox` sama dengan `contentViewBox`.
- Layout JSON punya `contentViewBox`, `renderViewBox`, `verseBoxes`, dan rect numerik.
- WebP tersedia dan dimensinya sesuai `renderViewBox`.
- `verseBoxes` dan `sectionHeaderBoxes` masih berada dalam area crop.

Untuk validasi SVG/layout saja:

```sh
npm run validate:mushaf-assets -- --no-webp
```

## Visual QA

Generate halaman HTML untuk sample visual QA:

```sh
npm run qa:mushaf-assets
```

Output:

```txt
dist/quran-mushaf/v1/visual-qa.html
dist/quran-mushaf/v1/page-preview.html
```

Default sample mengikuti PRD:

```txt
001, 002, 003, 022, 255, 582, 604
```

Untuk sample khusus:

```sh
npm run qa:mushaf-assets -- --pages=1,2,604
```

Untuk cek satu halaman dengan tampilan portrait seperti target mobile:

```txt
http://localhost:8080/quran-mushaf/v1/page-preview.html?page=003
```

Jalankan static server lokal:

```sh
npx serve dist -l 8080
```

`page-preview.html` default memakai WebP. Untuk membandingkan SVG:

```txt
http://localhost:8080/quran-mushaf/v1/page-preview.html?page=003&format=svg
```

Catatan: membuka `pages/003.svg` langsung di browser desktop landscape akan mengikuti ukuran viewport browser. Untuk membandingkan crop mushaf, gunakan `page-preview.html` atau render dari app dengan container sesuai rasio `contentViewBox`.

## Publish

Untuk fase awal, publish script menyalin folder versioned ke static root lokal.
Folder itu bisa diupload ke Nginx, R2, S3, Supabase Storage, Vercel, atau Netlify.

```sh
npm run publish:mushaf-assets -- --target-dir ../static-root
```

Hasil:

```txt
../static-root/quran-mushaf/v1/manifest.json
../static-root/quran-mushaf/v1/pages/001.svg
../static-root/quran-mushaf/v1/layouts/001.json
../static-root/quran-mushaf/v1/webp/001.webp
```

Gunakan cache header ini untuk folder versi seperti `/quran-mushaf/v1/**`:

```txt
Cache-Control: public, max-age=31536000, immutable
```

## Crop Policy

Crop tidak memakai angka fixed global. Pipeline mengambil union dari:

- `verseBoxes`
- header surah
- bismillah
- elemen mushaf penting yang ikut terbaca sebagai path dalam line penting

Lalu pipeline menambahkan padding kecil sesuai PRD. Jika padding atau algoritma crop berubah,
publish sebagai versi baru, misalnya `v2`.

## Mobile Integration

Mobile app sebaiknya membaca:

```txt
https://cdn.ashiil.app/quran-mushaf/v1/webp/001.webp
https://cdn.ashiil.app/quran-mushaf/v1/pages/001.svg
https://cdn.ashiil.app/quran-mushaf/v1/layouts/001.json
```

Fallback lama tetap aman dipertahankan:

```txt
WebP gagal -> SVG CDN
CDN layout gagal -> parse raw SVG lokal seperti sekarang
```

## Tafsir per Ayat

Tafsir dari EQuran.id dapat diproses menjadi objek JSON statis per ayat. Sumber
data aslinya adalah Kementerian Agama Republik Indonesia dan atribusi EQuran.id
disertakan pada setiap objek serta manifest.

Build seluruh 114 surat (6.236 ayat):

```sh
npm run build:tafsir-assets
```

Generator mengunduh maksimal tiga surat secara paralel, melakukan retry dengan
batas wajar, dan menyimpan respons sumber di `raw/tafsir` agar proses berikutnya
tidak perlu mengunduh ulang. Gunakan `--force` untuk memperbarui cache:

```sh
npm run build:tafsir-assets -- --force
```

Build surat tertentu untuk pengujian:

```sh
npm run build:tafsir-assets -- --surahs=1,2,36
```

Output dibuat tanpa ekstensi agar path objek CDN langsung sesuai nomor surat dan
ayat:

```txt
dist/tafsir/manifest.json
dist/tafsir/1/1
dist/tafsir/2/4
```

Validasi seluruh output sebelum upload:

```sh
npm run validate:tafsir-assets
```

Contoh URL production:

```txt
https://quran-cdn.kasirq.id/tafsir/2/4
https://quran-cdn.kasirq.id/tafsir/manifest.json
```

Upload ke R2 menggunakan kredensial yang sama dengan aset mushaf:

```sh
R2_ACCOUNT_ID=... \
R2_ACCESS_KEY_ID=... \
R2_SECRET_ACCESS_KEY=... \
npm run upload:tafsir-assets
```

Uploader memberi file ayat tanpa ekstensi header
`Content-Type: application/json; charset=utf-8` dan cache immutable.

Jika sudah login lewat Wrangler, siapkan bulk manifest lalu upload tanpa
membuat access key R2 tambahan:

```sh
npm run prepare:tafsir-r2-upload
npx wrangler r2 bulk put cdn-quran \
  --remote \
  --filename=dist/tafsir-r2-upload.json \
  --content-type="application/json; charset=utf-8" \
  --cache-control="public, max-age=31536000, immutable" \
  --concurrency=20 \
  --force
```
