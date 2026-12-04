# Catatan Sistem KPI Collection

Penjelasan cara kerja tiap menu yang sebelumnya tampil di layar, dipindahkan ke sini supaya tampilan lebih bersih.
Tanda … menandai bagian yang di layar diisi angka atau nama secara dinamis.

Yang tetap tampil di layar: pesan error, peringatan data (syarat gagal, kolom belum diatur, dsb.), status kosong, status proses, dan aturan isian yang mencegah kesalahan.

## Analitik — Prioritas Cabang

- **Fungsi menu:** Seluruh cabang diurutkan dari skor KPI rata-rata terendah, lengkap dengan jumlah karyawan di bawah KPI 3 — untuk menyusun urutan intervensi.
- Skor rata-rata dihitung dari total skor tertimbang tiap karyawan. Peringkat tetap mengikuti skor terendah walau urutan tabel diganti. Cabang dengan kurang dari tiga karyawan ditandai “data tipis”.

## Arsip Data Mentah (Rekon EOM)

- **Fungsi menu:** Data mentah dari API hanya menyimpan snapshot HARI INI — begitu bulan berganti, data bulan lalu hilang. Unggah rekon data EOM (akhir bulan) di sini supaya periode itu tetap bisa dihitung ulang nanti kalau ada rumus indikator yang diperbaiki.
- Isi template dengan data mentah akhir bulan (dari sistem sumber, mis. CONFINS), lalu unggah di sini. Header kolom harus persis seperti template.
- Langsung dijalankan untuk periode ini setelah rekon data EOM diterbitkan.
- Hanya satu batch bisa aktif ("Aktif") per periode.

## CRUD Kolom API

- **Fungsi menu:** Menentukan kolom mana yang diambil saat cron menarik data dari API, dan mana yang ditawarkan saat menyusun rumus indikator.
- Kolom inti dibuat bersama sistem dan tidak bisa dihapus. Hanya kolom bertanda “Ditarik: ya” yang diambil saat cron berjalan.
- Kolom inti: nama dan jenisnya dikunci, dan tidak bisa dihapus. Bila tidak dipakai lagi, hilangkan centang Aktif (sembunyikan dari rumus) atau Ditarik (berhenti diambil dari API).
- Kolom turunan tidak pernah diambil dari API — nilainya dihitung sesudah data masuk, lewat menu Kolom Turunan.

## Create Indicator

- **Fungsi menu:** Susun rumus indikator dari kolom data API, uji atas data mentah sungguhan, lalu daftarkan ke jabatan dan produk yang dinilai.
- Salin tabel ini ke pendaftaran lain pada indikator yang sama — isi yang sudah ada di sana akan ditimpa. Setelah disalin, tiap pendaftaran tetap bisa diedit sendiri-sendiri.
- Pencapaian mentah dikali faktor ini sebelum dicocokkan ke target/pita — pakai kalau jabatan ini juga menghandle produk lain, jadi porsi kerjanya di sini cuma sebagian (mis. 50 untuk yang menghandle 2 produk). 100 = diakui penuh, tidak mengubah apa pun.
- Indikator ini dihitung dan disimpan, tapi tidak dinilai dan tidak membayar apa pun. Gunanya semata supaya angkanya bisa dibaca sebagai syarat atau pemilih pita oleh indikator berperan Nominal bersyarat — misalnya jumlah kontrak atau rupiah bahan kerja. Tidak ada yang perlu diisi di sini.
- Nominal datar: cair penuh bila semua syarat di bawah lolos, nol bila ada satu saja yang gagal. Besarnya tidak mengikuti skor, melainkan diambil dari pita rupiah.
- Kosong berarti tidak ada yang menahan — nominalnya selalu cair.
- Batas bawah termasuk, batas atas tidak — pita “≥ 100.000.000” berarti 100 JT pas ikut masuk.
- Nilai efeknya mengikuti hasil hitungan indikator ini, bukan nilai tetap: tiap 1 satuan hasil hitung … nominal insentif sebesar angka di bawah — dikalikan langsung, bukan dijumlah sekali saja.
- Efek … hanya berlaku bila semua syarat lolos — mis. "SR TT 1 ≥ 90". Satu saja gagal, efeknya 0 dan alasannya tercatat. Kosong berarti selalu berlaku. Indikator syarat harus terdaftar untuk jabatan dan produk yang sama; bila angkanya tidak ada, syarat dianggap gagal.
- Untuk … yang nominalnya bertingkat menurut suatu nilai — mis. total bahan kerja. Bila pita diisi, nilai efek per satuan di atas diabaikan : besarnya diambil dari pita (setelah semua syarat lolos), lalu … insentif dasar. Kosongkan pita untuk memakai nilai efek per satuan seperti biasa.
- Poin di sini adalah nomor tier itu sendiri (1, 2, 3, …), bukan skor. Tier hasil pita ini disilang grading cabang untuk mencari nominal di halaman Tabel Tier Insentif.
- Isi Bobot KPI kalau indikator ini ikut skor KPI, Bobot insentif kalau ikut skor insentif reguler — boleh salah satu, boleh dua-duanya dengan angka berbeda. Yang dikosongkan berarti tidak ikut skema itu.
- Target diambil otomatis dari menu Target Tier saat dihitung: periode, kelompok produk (MIX/R2/R4), dan cabang karyawan (jatuh ke area bila baris cabang tidak ada). Standard: lolos ambang tier aktif → skor = tier itu, tidak lolos → 1. Rasio: skor = tier tertinggi (t5→t1) yang sudah terlampaui, minimal 1 (kelimanya wajib terisi). Delq makin kecil makin baik; Coll makin besar makin baik. Cabang yang targetnya rasio dinilai dengan rumus indikator ini; cabang yang targetnya amount (mis. sebagian cabang R4) dinilai dengan indikator pada pilihan "Rumus untuk cabang bertarget amount" — bila belum dipilih, cabang itu tidak bisa dinilai dan ditandai.
- Pita menggantikan tiga ambang di bawah kalau diisi — cocok untuk target bertingkat lebih dari tiga. Kosongkan pita untuk memakai tiga ambang biasa.
- dihitung dari atas ke bawah, persis seperti terbaca
- Indikator hanya dihitung untuk pasangan yang terdaftar di sini. Bobot KPI dan bobot insentif berdiri sendiri — kosongkan salah satu bila indikator ini tidak ikut skema tersebut.
- Kolom yang bisa dipakai Kolom rumus berasal dari CRUD Kolom API dan Kolom Turunan. Kolom baru terisi pada tarikan berikutnya.
- Angka yang dipakai uji “Uji rumus” membaca data mentah hasil tarikan terakhir — periksa isinya di Sample Data API atau status tarikan di Data API.
- tanpa syarat = seluruh baris milik orang itu
- Tanpa pengaturan ini, seluruh baris yang lolos syarat diakui 100%. Pakai bila tiap nilai diakui berbeda — mis. BTC 50%, Lunas 80%.
- Nilai yang tidak didaftarkan di sini diakui 0%.

## Dasbor Karyawan

- **Fungsi menu:** Pencapaian KPI dan perkiraan insentif Anda pada periode terpilih.
- Gabungan seluruh anggota, final menunggu tutup buku
- Indikator yang gagal di banyak orang biasanya soal proses atau target, bukan soal orang per orang.
- Diurutkan dari rata-rata terendah supaya yang tertinggal terlihat lebih dulu.
- Butuh rincian per orang? Buka Tim saya untuk melihat seluruh indikator tiap anggota.
- Ada angka yang menurut Anda keliru? Ajukan koreksi lewat menu Request. Sertakan nomor kontrak atau nama debitur agar tim data bisa menelusuri barisnya.

## Dasbor Tim

- **Fungsi menu:** Ringkasan pencapaian tim Anda pada periode …. Hanya memuat orang yang boleh Anda lihat.
- Delapan anggota dengan skor terendah pada indikator yang paling banyak dinilai. Semakin ke tepi semakin baik; lekukan ke dalam menandai indikator yang tertinggal.
- Berapa orang berada di tiap rentang skor.
- Rata-rata beberapa periode terakhir.
- Diurutkan dari rata-rata terendah — ini yang paling berdampak bila dibenahi.
- Anggota dengan skor terendah, beserta indikator yang paling menahannya.
- Ingin melihat rincian per orang? Buka Tim saya.

## Data API

- **Fungsi menu:** Data mentah ditarik berkala dari API collection, lalu diolah jadi angka KPI periode berjalan. Penimpaan bersifat semua-atau-tidak.
- Log penarikan terjadwal dan manual. Riwayat dipangkas sendiri, hanya 50 terbaru yang disimpan.
- Paket Vercel Hobby hanya mengizinkan cron harian, jadi jadwalnya dipasang di layanan luar. Arahkan cron-job.org ke alamat berikut tiap jam, dengan CRON_SECRET yang sama seperti di Environment Variables:

## Data KPI

- **Fungsi menu:** Pilih cabang untuk melihat pencapaian tiap karyawan. Karyawan dengan skor terendah tampil paling atas.
- — tidak dinilai dan tidak dibayar

## Data Pendukung

- **Fungsi menu:** Data tambahan yang digabung ke data API lewat agreement_no. Baris yang dinonaktifkan berhenti dipakai perhitungan.
- Nomor kontrak yang sudah ada diperbarui, bukan digandakan.
- “Masih aktif” = baris yang isinya belum ditimpa unggahan berikutnya.

## Grading Cabang

- **Fungsi menu:** Grading cabang (Large/Medium/Small) per produk, dipakai jabatan bermekanisme “tabel tier” — disilang dengan tier orangnya untuk menentukan nominal di Tabel Tier Insentif.
- Format mengikuti daftar kolom sistem: urutan kolom di Excel bebas, dan kolom baru di template otomatis dikenali.
- Default tier per bucket di template Target Tier.
- Baris berlaku sejak periode yang dipilih dan seterusnya, sampai ada baris lebih baru yang menggantikannya — tidak ada tanggal berakhir. Untuk mengubah grading yang sudah ada, tambahkan baris baru dengan periode yang lebih baru; baris lama tetap disimpan supaya insentif periode lampau tidak ikut berubah.

## KPI Harian (admin)

- **Fungsi menu:** Progres berjalan bulan ini, dihitung langsung dari data API.
- **Fungsi menu:** Progres berjalan bulan ini. Pilih cabang untuk melihat posisi tiap karyawan dan proyeksi insentifnya.

## KPI Harian (karyawan)

- **Fungsi menu:** Posisi berjalan bulan ini dari data API — bukan angka final. Halaman KPI biasa tetap menampilkan hasil yang sudah ditutup.
- Diurutkan dari skor terendah — yang paling perlu dibantu di atas.

## Kartu Reward (Data KPI, KPI Harian)

- Tiap kartu memuat poin-poin yang menentukannya: syarat kelayakan dan penentu besar nominal.

## Kolom Turunan

- **Fungsi menu:** Kolom hasil olahan dari kolom lain — termasuk kolom data pendukung. Dihitung ulang otomatis tiap tarikan API.
- Tiap baris data dicocokkan ke band setiap sumbu tabel, lalu nilai sel kombinasinya ditulis ke kolom ini. Baris yang tidak cocok di salah satu sumbu bernilai 0. Versi tabel dipilih otomatis menurut periode berjalan. Sumbu, band, dan nilai sel diatur di menu Tabel Parameter.
- Aturan olahan yang ikut dihitung setiap data API masuk.

## Laporan Indikator

- **Fungsi menu:** Per periode (bulan berlaku): indikator yang terdaftar di tiap jabatan·produk beserta perannya (Reguler, Reward, Penalty, dll.), bobot KPI, bobot insentif, faktor pengakuan, dan statusnya — dibaca langsung dari Create Indicator.

## Login

- Data KPI diterbitkan tim data setiap awal bulan. Pantau progres harian, lihat perhitungan insentif secara transparan, dan ajukan koreksi langsung dari aplikasi.
- Gunakan Nomor Induk Karyawan (NIK) dan password kepegawaian Anda.

## Master Cabang API

- Kode BranchID yang dipakai API collection, dipetakan ke nama cabang internal. Hanya cabang berstatus aktif yang ikut ditarik tiap jam.
- Nama cabang sebaiknya sama persis dengan yang dipakai di data pengguna, supaya baris KPI dari API tergabung dengan data cabang yang sudah ada.
- Satu baris per cabang, dipisah koma. Kolom ketiga (area) boleh dikosongkan. Kode yang sudah terdaftar akan diperbarui, bukan digandakan — jadi aman menempelkan ulang seluruh daftar.
- Lihat hasil tarikan dan riwayatnya di Data API, atau contoh isi datanya di Sample Data API.

## Master Hierarki

- **Fungsi menu:** Menentukan siapa boleh melihat KPI siapa. Atasan hanya melihat jabatan yang ada di bawahnya pada rantai, dan hanya dalam cabang/area sendiri.
- Masukkan NIK atasan, lalu NIK orang yang seharusnya dia lihat. Kosongkan NIK kedua untuk melihat seluruh daftar beserta yang tersembunyi.
- Seret kartu untuk mengubah urutan. Nomor 1 adalah atasan langsung. Atasan bernomor besar boleh melihat KPI semua yang bernomor lebih kecil.
- Contoh membaca rantai: FC TT R2 → BCS TT → BCH F → BCH FE → ACH → BM → AM. BCH F melihat KPI FC TT R2 dan BCS TT, tapi tidak melihat BCH FE ke atas.
- Rantai atasan menentukan siapa yang boleh melihat KPI pemegang jabatan ini.
- dari atasan langsung ke paling atas
- Urutan menentukan susunan diagram. Tanda “se-area” membuat pemegang level itu melihat seluruh cabang dalam areanya, bukan satu cabang saja.

## Master Produk

- **Fungsi menu:** Menentukan produk apa yang ditangani tiap jabatan. Jabatan MIX menangani lebih dari satu produk, dan menerima indikator kedua produknya.
- Kode produk dipakai untuk mencocokkan indikator dengan jabatan.
- Klik kode produk untuk menyalakan atau mematikannya — tersimpan langsung.
- Kode dipakai mencocokkan indikator; nama hanya untuk tampilan.

## Pagu Insentif

- Nominal maksimal per jabatan dan produk. Nominal yang dibayarkan = (skor insentif ÷ pembagi) × pagu, dan nol bila skor di bawah minimal.
- Nominalnya datang dari indikator yang perannya disetel Nominal bersyarat di Create Indicator : cair penuh bila semua syarat lolos, nol bila ada yang gagal. Tidak ada pagu, skor minimal, maupun pembagi yang perlu diisi di sini karena besarnya tidak mengikuti skor.
- Nominal = skor ÷ pembagi × pagu menurut grading cabang. Pagu tiap kelas (Large/Medium/Small) diisi di Tabel Tier Insentif sebagai baris tier 1. Cair bila skor mencapai skor minimal.
- Nominalnya dicari dari Tabel Tier Insentif berdasar tier (dari indikator berperan "Penentu tier") dan kelas cabang orangnya. Tanpa indikator penentu tier, semua orang dianggap tier 1 — cukup isi tier 1 per kelas cabang. Nominal baru cair bila skor total mencapai skor minimal di atas.
- Contoh: skor … penuh menghasilkan …; skor … menghasilkan ….
- Bobot insentif tiap indikator diatur di Create Indicator. Perubahan pagu baru berlaku pada penghitungan berikutnya.

## Pengguna & Akses

- **Fungsi menu:** Kelola akun login, penempatan jabatan, dan pantau seberapa sering tiap akun dipakai.
- Unduh contoh berkasnya dulu supaya susunan kolomnya pasti cocok. Berkas hasil Ekspor Excel di atas juga bisa langsung diunggah ulang di sini -- kolomnya sudah cocok, jadi berguna untuk memperbarui banyak akun sekaligus (mis. ubah kolom AKTIF jadi "Tidak" untuk beberapa NIK, lalu unggah ulang berkas yang sama).
- Lengkapi formulir untuk membuat kredensial akun dan hak akses.
- Menentukan KPI siapa saja yang bisa dilihat
- Ketentuan akses: peran menentukan menu yang tampil. Yang menentukan KPI siapa saja yang bisa dilihat adalah jabatan — diatur lewat rantai hierarki di menu Master Hierarki.
- “Akses 30h” menghitung berapa kali akun membuka halaman dalam 30 hari terakhir, bukan sekadar login. Akun dengan akses di bawah 3 ditandai “Jarang”.

## Peran & Menu

- **Fungsi menu:** Menentukan menu apa saja yang terlihat untuk tiap peran. Peran bawaan tidak bisa dihapus, tapi hak menunya tetap boleh diatur.
- Peran bertanda bawaan dipakai aturan hierarki dan mesin hitung, jadi kodenya dikunci.
- Klik nama peran di kepala kolom untuk mengubah hak menunya.
- Peran bawaan: kode tidak bisa diubah dan tidak bisa dihapus, karena aturan hierarki dan mesin hitung bersandar padanya.
- Kode dipakai di database dan tidak bisa diubah setelah disimpan. Gunakan huruf kecil tanpa spasi, mis. manajemen_ho.
- Centang menu yang dapat diakses pemegang peran ini saat login.

## Report Bulanan

- **Fungsi menu:** Baris hasil hitung bersumber API per periode: unduh sebagai Excel atau hapus. Baris dari impor Excel tidak ikut dihitung maupun dihapus di sini.

## Request / Helpdesk

- **Fungsi menu:** admin ? "Pusat penanganan kendala sistem dan permohonan koreksi data KPI. Tiket yang belum disentuh muncul paling atas." : "Ajukan koreksi kalau ada angka yang tidak sesuai catatan Anda. Rata-rata dijawab dalam 2 hari kerja.
- Catatan ini tampil permanen di kartu ringkasan tiket milik pemohon.
- Laporkan angka yang tidak sesuai, data yang tidak muncul, atau kendala akses aplikasi.
- Semakin spesifik, semakin cepat tim data menemukan barisnya.
- Penanganan: request rata-rata dijawab tim data dalam 2 hari kerja. Pantau perkembangannya di halaman ini — tiket dengan pembaruan ditandai titik biru.
- Pantau perkembangan dan balasan tim data langsung di halaman Request — tiket dengan pembaruan ditandai titik biru.

## Riwayat Unggahan

- **Fungsi menu:** Setiap unggahan tersimpan lengkap dengan berkas aslinya selama 24 bulan.

## Sample Data API

- **Fungsi menu:** Contoh baris dari tarikan terakhir, kolom terkurasi. Untuk memeriksa status dan riwayat penarikannya, lihat Data API.

## Sumber Data

- **Fungsi menu:** Daftar sumber yang boleh dipakai untuk kalkulasi indikator. Sumber tambahan otomatis digabung ke data utama melalui nomor kontrak — satu baris per kontrak.
- Kosong = sama dengan nama kunci gabung.
- Pakai titik untuk yang bersarang, mis. result.rows.
- Kosongkan bila API-nya terbuka. Nilai di sini ikut terkirim pada setiap permintaan.

## Tabel Parameter

- **Fungsi menu:** Nilai rupiah yang dicari dari kombinasi beberapa sumbu, mis. kategori bahan kerja × OSP × PD. Dipakai lewat Kolom Turunan mode “Tabel parameter”.
- Satu tabel bisa punya beberapa versi; periode memakai versi terbaru yang sudah berlaku.
- Sumbu terakhir tampil sebagai kolom matriks.

## Tabel Tier Insentif

- **Fungsi menu:** Nominal untuk jabatan+produk bermekanisme “tabel tier” — dicari lewat kombinasi tier orang dan grading cabang (Large/Medium/Small), bukan rumus skor ÷ pembagi × pagu.
- Nominal diubah langsung di tabel dan tersimpan saat kotaknya ditinggalkan. … berarti kombinasi itu belum diisi — bukan nol sengaja. Grading cabang diatur di Grading Cabang.

## Target Tier

- **Fungsi menu:** Target Delq & Coll per periode, kelompok produk (MIX/R2/R4), dan cabang atau area. Dipakai indikator yang di Create Indicator bersumber Tabel Target Tier.

## Tim Saya

- **Fungsi menu:** … orang, periode …. Diurutkan dari skor terendah supaya yang butuh bantuan terlihat lebih dulu.
- Diurutkan dari rata-rata terendah
- Klik satu cabang untuk melihat daftar orangnya. Detail semua indikator bila perlu menelusuri sampai per indikator.

## Tracing KPI

- **Fungsi menu:** Telusuri perhitungan satu NIK, langkah demi langkah — bahan, target, skor, sampai nominal yang diterima.
- Langkah penelusuran formula &amp; bukti data Angka yang tampil dibaca dari hasil mesin hitung, bukan dihitung ulang 1 Ketik NIK karyawan NIK yang terdaftar di Pengguna &amp; Akses. Jabatannya menentukan target dan pagu yang dibaca. 2 Pilih periode Periode berjalan ikut menampilkan baris data mentahnya; periode lampau hanya angka yang tersimpan. 3 Periksa rantainya Bahan → target → skor → bobot → rupiah, lengkap dengan temuan susunan yang janggal.
- — tidak dirujuk reward mana pun
- Angka total skor insentif inilah yang dipakai kartu insentif di bawah — bukan skor KPI. Kalau bobot insentif kosong, indikator itu tidak menyumbang rupiah sama sekali betapapun tinggi skornya.
- Skor diinterpolasi lurus di antara ambang.
- Tidak ada pita maupun ambang KPI 3 — indikator ini memang tidak dinilai lewat skor.
- Peran … tidak pernah menyumbang lewat bobot — sumbangannya ke rupiah dihitung di kartu insentif di bawah.
- Tidak ada gerbang — tidak ada yang menahan pencairan baris ini.
- Angka-angka di poin penentu di atas berasal dari indikator berikut. Buka masing-masing untuk melihat bahan dan rumusnya.

## Unggah Data Excel

- **Fungsi menu:** Data karyawan tidak berubah sampai langkah terakhir. Batch sebelumnya tetap tersimpan dan bisa diaktifkan kembali.
- Periode dan jenis data menentukan ke mana baris-baris ini diterbitkan.
- Gunakan sheet KPI Calculation seperti biasa. Sheet dikenali otomatis.
- Pasangkan kolom di berkas Excel dengan kolom sistem.
- Nomor baris merujuk ke baris di berkas Excel Anda.
