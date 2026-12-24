<script lang="ts">
	import { resolve } from '$app/paths';
	import {
		CandlestickChart,
		Activity,
		RadioTower,
		History,
		ArrowUpRight,
		ArrowDownRight,
		PauseCircle,
		ShieldAlert,
		Clock,
		Compass,
		Layers,
		MousePointer2,
		CheckCircle2
	} from 'lucide-svelte';

	type GuideTab = 'chart' | 'signal' | 'scanner' | 'backtest';

	const tabs: { id: GuideTab; label: string }[] = [
		{ id: 'chart', label: 'Chart' },
		{ id: 'signal', label: 'Signal' },
		{ id: 'scanner', label: 'Scanner' },
		{ id: 'backtest', label: 'Backtest' }
	];

	let activeTab = $state<GuideTab>('chart');

	const drawingTools = [
		{
			name: 'Cursor',
			how: 'Mode standar untuk memilih gambar yang sudah ada atau menggeser chart.'
		},
		{
			name: 'Trendline & Ray',
			how: 'Klik dua titik (misalnya dua swing low). Ray memanjangkan garis ke arah kanan.'
		},
		{
			name: 'H-Line & H-Ray',
			how: 'Satu klik untuk menandai level harga. H-Line penuh kiri ke kanan, H-Ray hanya ke kanan.'
		},
		{
			name: 'V-Line',
			how: 'Satu klik untuk menandai waktu tertentu, seperti pembukaan sesi atau rilis berita.'
		},
		{
			name: 'Box',
			how: 'Klik dua sudut diagonal untuk menandai area konsolidasi atau zona suplai/permintaan.'
		},
		{
			name: 'FIB (Retracement)',
			how: 'Klik titik awal dan akhir impuls. Menampilkan level 0.236 sampai 0.786 untuk area koreksi.'
		},
		{
			name: 'FIBx (Extension)',
			how: 'Tiga klik: A (awal tren), B (puncak atau dasar), C (ujung koreksi). Menampilkan target 0.618, 1, 1.272, 1.618, 2.0, dan 2.618.'
		},
		{
			name: 'Long / Short R:R',
			how: 'Dua klik: klik harga Entry, lalu klik harga Stop Loss. Target TP otomatis dihitung. Saat gambar dipilih, bar di atas chart mengubah rasio ke 1:1.5, 1:2, 1:3, atau 1:4.'
		},
		{
			name: 'Measure',
			how: 'Klik dua titik untuk menghitung selisih harga, persentase perubahan, dan jumlah candle.'
		},
		{
			name: 'Magnet',
			how: 'Menarik titik klik ke harga Open, High, Low, atau Close candle terdekat agar garis akurat.'
		}
	];

	const scoreWeights = [
		{
			name: 'Trend (EMA 20, 50, 200)',
			weight: '20%',
			note: 'Posisi harga terhadap tiga garis EMA.'
		},
		{
			name: 'Struktur pasar',
			weight: '20%',
			note: 'Arah bias (HH/HL atau LH/LL), ditambah bonus SFP dan FVG searah.'
		},
		{
			name: 'Momentum (RSI)',
			weight: '15%',
			note: 'Zona RSI dan konfirmasi divergensi reguler atau hidden.'
		},
		{
			name: 'Volume dan sesi',
			weight: '15%',
			note: 'Perbandingan volume saat ini dengan rata-rata 20 candle (RVol) serta jam killzone.'
		},
		{
			name: 'Derivatif (OI dan funding)',
			weight: '10%',
			note: 'Kombinasi perubahan Open Interest dan arah harga, serta tingkat funding rate.'
		},
		{ name: 'Volatilitas', weight: '10%', note: 'Kondisi ATR dan rezim pergerakan pasar.' },
		{
			name: 'Konsensus timeframe besar',
			weight: '10%',
			note: 'Kesesuaian arah dengan timeframe di atasnya.'
		}
	];

	const oiMatrix = [
		{
			cond: 'Harga naik + OI naik',
			label: 'Long buildup',
			color: 'text-[#30d158] bg-[#30d158]/15',
			meaning: 'Posisi beli baru masuk mengikuti kenaikan. Tren naik cenderung lebih tahan.'
		},
		{
			cond: 'Harga naik + OI turun',
			label: 'Short covering',
			color: 'text-[#ffd60a] bg-[#ffd60a]/15',
			meaning:
				'Kenaikan dipicu penutupan posisi short, bukan modal baru. Rawan melemah bila dorongan selesai.'
		},
		{
			cond: 'Harga turun + OI naik',
			label: 'Short buildup',
			color: 'text-[#ff453a] bg-[#ff453a]/15',
			meaning: 'Posisi jual baru bertambah saat harga turun. Tekanan jual masih aktif.'
		},
		{
			cond: 'Harga turun + OI turun',
			label: 'Long liquidation',
			color: 'text-[#98989d] bg-white/[0.08]',
			meaning:
				'Posisi beli ditutup paksa atau cut loss massal. Sering muncul mendekati akhir penurunan cepat.'
		}
	];
</script>

<svelte:head>
	<title>Panduan · SANDX Terminal</title>
</svelte:head>

<div class="mx-auto flex max-w-5xl flex-col gap-4 pb-10">
	<!-- Header -->
	<div class="flex flex-col gap-1.5 px-1 pt-1">
		<h1 class="text-[22px] font-bold tracking-tight text-white sm:text-[26px]">Panduan</h1>
		<p class="max-w-2xl text-[13px] leading-relaxed text-[#98989d]">
			Penjelasan cara membaca chart, sinyal, scanner, dan backtest di SANDX Terminal. Pilih tab di
			bawah sesuai menu yang sedang kamu pakai.
		</p>
	</div>

	<!-- Segmented Tab Switcher -->
	<div
		role="tablist"
		aria-label="Kategori panduan"
		class="no-scrollbar flex w-full items-center gap-1 overflow-x-auto rounded-2xl border border-white/[0.08] bg-[#141416] p-1 sm:w-fit"
	>
		{#each tabs as tab (tab.id)}
			{@const selected = activeTab === tab.id}
			<button
				type="button"
				role="tab"
				aria-selected={selected}
				aria-controls={`panel-${tab.id}`}
				onclick={() => (activeTab = tab.id)}
				class="flex shrink-0 items-center gap-2 rounded-xl px-4 py-2 text-[13px] font-medium transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-[#0a84ff] focus-visible:outline-none {selected
					? 'bg-[#0a84ff] font-semibold text-white'
					: 'text-[#98989d] hover:bg-white/[0.06] hover:text-white'}"
			>
				{#if tab.id === 'chart'}
					<CandlestickChart class="h-3.5 w-3.5" aria-hidden="true" />
				{:else if tab.id === 'signal'}
					<Activity class="h-3.5 w-3.5" aria-hidden="true" />
				{:else if tab.id === 'scanner'}
					<RadioTower class="h-3.5 w-3.5" aria-hidden="true" />
				{:else}
					<History class="h-3.5 w-3.5" aria-hidden="true" />
				{/if}
				<span>{tab.label}</span>
			</button>
		{/each}
	</div>

	<!-- TAB 1: CHART -->
	{#if activeTab === 'chart'}
		<div id="panel-chart" role="tabpanel" class="flex flex-col gap-4">
			<section
				class="flex flex-col gap-3 rounded-2xl border border-white/[0.08] bg-[#1c1c1e] p-4 sm:p-5"
			>
				<div class="flex flex-wrap items-center justify-between gap-2">
					<h2 class="text-[16px] font-semibold text-white">Pasar, timeframe, dan data live</h2>
					<div class="flex items-center gap-2 text-[12px]">
						<a
							href={resolve('/chart')}
							class="rounded-lg bg-[#0a84ff]/15 px-2.5 py-1 font-medium text-[#64d2ff] hover:bg-[#0a84ff]/25"
						>
							Buka Crypto Chart
						</a>
						<a
							href={resolve('/gold')}
							class="rounded-lg bg-[#ffd60a]/15 px-2.5 py-1 font-medium text-[#ffd60a] hover:bg-[#ffd60a]/25"
						>
							Buka Gold Chart
						</a>
					</div>
				</div>

				<p class="text-[13px] leading-relaxed text-[#d1d1d6]">
					Crypto Chart dan Gold Chart memakai mesin grafik yang sama. Untuk emas, kamu bisa
					berpindah antara <b class="text-white">XAUUSDT</b>, <b class="text-white">PAXGUSDT</b>,
					dan
					<b class="text-white">XAUTUSDT</b> dari tombol kuning di kiri atas chart.
				</p>

				<div class="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
					<div class="rounded-xl bg-[#141416] p-3">
						<div class="text-[11px] font-semibold text-[#8e8e93]">Sumber exchange</div>
						<p class="mt-1 text-[12px] leading-relaxed text-[#d1d1d6]">
							Binance Perp (default, ada data OI dan funding), Binance Spot, dan Bybit Perp. Bila
							jaringan ISP memblokir Bybit, pakai Binance.
						</p>
					</div>
					<div class="rounded-xl bg-[#141416] p-3">
						<div class="text-[11px] font-semibold text-[#8e8e93]">Timeframe dan histori</div>
						<p class="mt-1 text-[12px] leading-relaxed text-[#d1d1d6]">
							Tersedia 1m, 3m, 5m, 15m, 30m, 1h, 4h, 12h, 1D, 3D, dan 1W. Geser atau zoom ke kiri
							untuk memuat hingga 500 candle lama per tarikan.
						</p>
					</div>
					<div class="rounded-xl bg-[#141416] p-3">
						<div class="text-[11px] font-semibold text-[#8e8e93]">Status LIVE</div>
						<p class="mt-1 text-[12px] leading-relaxed text-[#d1d1d6]">
							Terminal membuka WebSocket langsung ke exchange. Jika browser menolak koneksi itu,
							data otomatis dialihkan ke relay server (SSE).
						</p>
					</div>
				</div>
			</section>

			<!-- ICT Bias Explained Clearly -->
			<section
				class="flex flex-col gap-3 rounded-2xl border border-white/[0.08] bg-[#1c1c1e] p-4 sm:p-5"
			>
				<div class="flex items-center gap-2">
					<Compass class="h-4 w-4 text-[#ffd60a]" aria-hidden="true" />
					<h2 class="text-[16px] font-semibold text-white">ICT Bias, EQ 50%, dan likuiditas</h2>
				</div>

				<p class="text-[13px] leading-relaxed text-[#d1d1d6]">
					Aktifkan tombol <b class="text-white">ICT</b> di baris toggle atau dari menu
					<b class="text-white">Indikator</b>. Terminal mengambil titik tertinggi dan terendah dari
					60 candle terakhir sebagai rentang harga aktif (dealing range), lalu membagi tengahnya di
					garis <b class="text-[#ffd60a]">EQ 50%</b>.
				</p>

				<div class="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
					<div class="rounded-xl bg-[#141416] p-3">
						<div class="text-[12px] font-semibold text-[#ff453a]">Discount (&lt; 47% rentang)</div>
						<p class="mt-1 text-[12px] leading-relaxed text-[#98989d]">
							Harga berada di separuh bawah rentang. Di sini area beli biasanya lebih masuk akal
							jika tren atau struktur mendukung naik.
						</p>
					</div>
					<div class="rounded-xl bg-[#141416] p-3">
						<div class="text-[12px] font-semibold text-[#ffd60a]">EQ (47% sampai 53%)</div>
						<p class="mt-1 text-[12px] leading-relaxed text-[#98989d]">
							Zona keseimbangan di tengah rentang. Risiko harga bolak-balik lebih tinggi, jadi
							banyak trader menunggu harga turun ke discount atau naik ke premium.
						</p>
					</div>
					<div class="rounded-xl bg-[#141416] p-3">
						<div class="text-[12px] font-semibold text-[#30d158]">Premium (&gt; 53% rentang)</div>
						<p class="mt-1 text-[12px] leading-relaxed text-[#98989d]">
							Harga berada di separuh atas rentang. Di zona ini trader biasanya mencari tanda
							melemah atau area jual saat bias turun.
						</p>
					</div>
				</div>

				<div class="rounded-xl bg-[#141416] p-3.5 text-[12px] leading-relaxed text-[#d1d1d6]">
					<b class="text-white">Draw on Liquidity (BSL / SSL):</b>
					Label kecil di chip ICT menunjukkan target likuiditas yang mungkin dituju harga. Saat bias bullish,
					terminal menunjuk ke <b class="text-white">BSL</b> (Buy-Side Liquidity di atas resistance,
					PDH, PWH, atau puncak rentang). Saat bias bearish, targetnya
					<b class="text-white">SSL</b> (Sell-Side Liquidity di bawah support, PDL, PWL, atau dasar rentang).
					Saat netral, fokus kembali ke EQ 50%.
				</div>
			</section>

			<!-- FVG, OB, Levels & Sessions -->
			<section
				class="flex flex-col gap-3 rounded-2xl border border-white/[0.08] bg-[#1c1c1e] p-4 sm:p-5"
			>
				<div class="flex items-center gap-2">
					<Layers class="h-4 w-4 text-[#64d2ff]" aria-hidden="true" />
					<h2 class="text-[16px] font-semibold text-white">
						FVG, Order Block, level harian/mingguan, dan sesi
					</h2>
				</div>

				<div class="grid grid-cols-1 gap-2.5 md:grid-cols-2">
					<div class="rounded-xl bg-[#141416] p-3.5">
						<div class="text-[13px] font-semibold text-[#30d158]">FVG (Fair Value Gap)</div>
						<p class="mt-1.5 text-[12px] leading-relaxed text-[#98989d]">
							Terbentuk dari 3 candle berurutan ketika harga bergerak cepat dan menyisakan celah
							tanpa tumpang tindih sumbu. <span class="text-[#30d158]">FVG+</span> (hijau) menandai
							celah naik yang berpotensi jadi penahan turun;
							<span class="text-[#ff453a]">FVG-</span> (merah) menandai celah turun yang berpotensi menahan
							kenaikan. Chart menampilkan maksimal 3 zona terdekat per sisi yang belum terisi penuh.
						</p>
					</div>

					<div class="rounded-xl bg-[#141416] p-3.5">
						<div class="text-[13px] font-semibold text-[#64d2ff]">OB (Order Block)</div>
						<p class="mt-1.5 text-[12px] leading-relaxed text-[#98989d]">
							Candle terakhir berlawanan arah tepat sebelum dorongan harga kuat.
							<span class="text-[#64d2ff]">OB+</span> (garis putus biru muda) menjadi area pantulan
							beli yang dipantau, sedangkan <span class="text-[#ff9f0a]">OB-</span> (oranye) menjadi area
							pantulan jual. Chart menampilkan maksimal 2 zona terdekat per sisi yang belum ditembus.
						</p>
					</div>

					<div class="rounded-xl bg-[#141416] p-3.5">
						<div class="text-[13px] font-semibold text-white">PDH/PDL, PWH/PWL, dan DO/WO</div>
						<p class="mt-1.5 text-[12px] leading-relaxed text-[#98989d]">
							Garis biru muda <b class="text-[#64d2ff]">PDH / PDL</b> adalah harga tertinggi dan
							terendah hari sebelumnya. Garis ungu <b class="text-[#bf5af2]">PWH / PWL</b> adalah
							tertinggi dan terendah minggu sebelumnya. Di menu Indikator kamu juga bisa menyalakan
							<b class="text-white">DO</b> (harga pembukaan hari ini) dan
							<b class="text-white">WO</b> (harga pembukaan minggu ini).
						</p>
					</div>

					<div class="rounded-xl bg-[#141416] p-3.5">
						<div class="flex items-center gap-1.5 text-[13px] font-semibold text-white">
							<Clock class="h-3.5 w-3.5 text-[#98989d]" aria-hidden="true" />
							<span>Sesi pasar global (jam WIB)</span>
						</div>
						<div class="mt-2 flex flex-col gap-1.5 text-[12px] tabular-nums">
							<div class="flex items-center justify-between">
								<span class="flex items-center gap-2 text-[#d1d1d6]">
									<span class="h-3 w-1 rounded-full bg-[#98989d]"></span>Sydney
								</span>
								<span class="text-[#8e8e93]">05:00 - 14:00 WIB</span>
							</div>
							<div class="flex items-center justify-between">
								<span class="flex items-center gap-2 text-[#d1d1d6]">
									<span class="h-3 w-1 rounded-full bg-[#64d2ff]"></span>Tokyo
								</span>
								<span class="text-[#8e8e93]">07:00 - 16:00 WIB</span>
							</div>
							<div class="flex items-center justify-between">
								<span class="flex items-center gap-2 text-[#d1d1d6]">
									<span class="h-3 w-1 rounded-full bg-[#ff9f0a]"></span>London
								</span>
								<span class="text-[#8e8e93]">14:00 - 23:00 WIB</span>
							</div>
							<div class="flex items-center justify-between">
								<span class="flex items-center gap-2 text-[#d1d1d6]">
									<span class="h-3 w-1 rounded-full bg-[#ff375f]"></span>New York
								</span>
								<span class="text-[#8e8e93]">19:00 - 04:00 WIB</span>
							</div>
						</div>
					</div>
				</div>

				<div class="rounded-xl bg-[#141416] p-3.5 text-[12px] leading-relaxed text-[#98989d]">
					<b class="text-white">Indikator tambahan di tombol Indikator:</b>
					Secara default chart hanya menyalakan EMA 20, EMA 50, Sesi, PDH/L, PWH/L, dan Volume agar ruang
					harga lega. Buka popover <b class="text-[#64d2ff]">Indikator</b> kapan saja untuk menyalakan
					EMA 200, panel bawah RSI (14), ICT Bias, FVG, OB, DO/WO, serta garis Entry/SL/TP dari sinyal
					aktif.
				</div>
			</section>

			<!-- Drawing Toolbar -->
			<section
				class="flex flex-col gap-3 rounded-2xl border border-white/[0.08] bg-[#1c1c1e] p-4 sm:p-5"
			>
				<div class="flex items-center gap-2">
					<MousePointer2 class="h-4 w-4 text-[#0a84ff]" aria-hidden="true" />
					<h2 class="text-[16px] font-semibold text-white">Alat gambar dan shortcut</h2>
				</div>

				<p class="text-[13px] text-[#98989d]">
					Semua gambar tersimpan otomatis di browser per kombinasi exchange dan pair.
				</p>

				<div class="overflow-x-auto rounded-xl border border-white/[0.08]">
					<table class="w-full text-left text-[12px]">
						<thead class="bg-[#141416] text-[11px] text-[#8e8e93]">
							<tr>
								<th class="px-3.5 py-2.5 font-medium">Alat</th>
								<th class="px-3.5 py-2.5 font-medium">Cara pakai</th>
							</tr>
						</thead>
						<tbody class="divide-y divide-white/[0.06] text-[#d1d1d6]">
							{#each drawingTools as tool (tool.name)}
								<tr>
									<td class="px-3.5 py-2.5 font-semibold whitespace-nowrap text-white">
										{tool.name}
									</td>
									<td class="px-3.5 py-2.5 text-[#98989d]">{tool.how}</td>
								</tr>
							{/each}
						</tbody>
					</table>
				</div>

				<div class="flex flex-wrap gap-2 text-[11px] text-[#d1d1d6]">
					<span class="rounded-lg bg-[#141416] px-2.5 py-1"><b>Esc</b> batalkan alat aktif</span>
					<span class="rounded-lg bg-[#141416] px-2.5 py-1">
						<b>Ctrl+Z / Cmd+Z</b> urungkan gambar terakhir
					</span>
					<span class="rounded-lg bg-[#141416] px-2.5 py-1">
						<b>Delete</b> hapus gambar yang dipilih
					</span>
				</div>
			</section>
		</div>

		<!-- TAB 2: SIGNAL -->
	{:else if activeTab === 'signal'}
		<div id="panel-signal" role="tabpanel" class="flex flex-col gap-4">
			<section
				class="flex flex-col gap-3 rounded-2xl border border-white/[0.08] bg-[#1c1c1e] p-4 sm:p-5"
			>
				<div class="flex flex-wrap items-center justify-between gap-2">
					<h2 class="text-[16px] font-semibold text-white">Empat status sinyal</h2>
					<a
						href={resolve('/signals')}
						class="rounded-lg bg-[#0a84ff]/15 px-2.5 py-1 text-[12px] font-medium text-[#64d2ff] hover:bg-[#0a84ff]/25"
					>
						Buka halaman Signal
					</a>
				</div>

				<div class="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
					<div class="rounded-xl bg-[#141416] p-3.5">
						<div class="flex items-center justify-between">
							<span
								class="rounded-md bg-[#30d158]/15 px-2 py-0.5 text-[11px] font-semibold text-[#30d158]"
							>
								LONG
							</span>
							<ArrowUpRight class="h-4 w-4 text-[#30d158]" aria-hidden="true" />
						</div>
						<p class="mt-2 text-[12px] leading-relaxed text-[#98989d]">
							Arah beli selaras di struktur, momentum, dan filter. Level Entry, SL, dan TP muncul
							siap dicek.
						</p>
					</div>

					<div class="rounded-xl bg-[#141416] p-3.5">
						<div class="flex items-center justify-between">
							<span
								class="rounded-md bg-[#ff453a]/15 px-2 py-0.5 text-[11px] font-semibold text-[#ff453a]"
							>
								SHORT
							</span>
							<ArrowDownRight class="h-4 w-4 text-[#ff453a]" aria-hidden="true" />
						</div>
						<p class="mt-2 text-[12px] leading-relaxed text-[#98989d]">
							Arah jual selaras di struktur turun dan momentum. Gunakan level SL dan TP yang
							disertakan sebagai batas risiko.
						</p>
					</div>

					<div class="rounded-xl bg-[#141416] p-3.5">
						<div class="flex items-center justify-between">
							<span
								class="rounded-md bg-[#ffd60a]/15 px-2 py-0.5 text-[11px] font-semibold text-[#ffd60a]"
							>
								WAIT
							</span>
							<PauseCircle class="h-4 w-4 text-[#ffd60a]" aria-hidden="true" />
						</div>
						<p class="mt-2 text-[12px] leading-relaxed text-[#98989d]">
							Ada kecenderungan arah, tetapi posisi harga belum ideal untuk masuk. Tunggu pullback
							atau penutupan candle baru.
						</p>
					</div>

					<div class="rounded-xl bg-[#141416] p-3.5">
						<div class="flex items-center justify-between">
							<span
								class="rounded-md bg-white/[0.08] px-2 py-0.5 text-[11px] font-semibold text-[#d1d1d6]"
							>
								NO TRADE
							</span>
							<ShieldAlert class="h-4 w-4 text-[#98989d]" aria-hidden="true" />
						</div>
						<p class="mt-2 text-[12px] leading-relaxed text-[#98989d]">
							Filter menolak setup karena konflik dengan timeframe besar, volatilitas tidak cocok,
							atau skor terlalu rendah.
						</p>
					</div>
				</div>
			</section>

			<!-- Score & EV -->
			<section
				class="flex flex-col gap-3 rounded-2xl border border-white/[0.08] bg-[#1c1c1e] p-4 sm:p-5"
			>
				<h2 class="text-[16px] font-semibold text-white">
					Cara menghitung Quality Score dan Expected Value
				</h2>

				<div class="grid grid-cols-1 gap-3 md:grid-cols-12">
					<div class="overflow-hidden rounded-xl border border-white/[0.08] md:col-span-7">
						<table class="w-full text-left text-[12px]">
							<thead class="bg-[#141416] text-[11px] text-[#8e8e93]">
								<tr>
									<th class="px-3 py-2 font-medium">Komponen</th>
									<th class="px-3 py-2 font-medium">Bobot</th>
									<th class="px-3 py-2 font-medium">Yang dicek</th>
								</tr>
							</thead>
							<tbody class="divide-y divide-white/[0.06] text-[#d1d1d6]">
								{#each scoreWeights as row (row.name)}
									<tr>
										<td class="px-3 py-2 font-medium text-white">{row.name}</td>
										<td class="px-3 py-2 font-semibold text-[#64d2ff] tabular-nums">
											{row.weight}
										</td>
										<td class="px-3 py-2 text-[#98989d]">{row.note}</td>
									</tr>
								{/each}
							</tbody>
						</table>
					</div>

					<div class="flex flex-col gap-2.5 md:col-span-5">
						<div class="rounded-xl bg-[#141416] p-3.5 text-[12px] leading-relaxed text-[#98989d]">
							<div class="font-semibold text-white">Arti angka skor (0 sampai 100)</div>
							<div class="mt-2 flex flex-col gap-1 tabular-nums">
								<span><b class="text-[#30d158]">70 - 100:</b> banyak faktor searah.</span>
								<span><b class="text-[#ffd60a]">50 - 69:</b> cukup, tunggu konfirmasi ekstra.</span>
								<span><b class="text-[#ff453a]">Di bawah 50:</b> risiko tinggi, hindari masuk.</span
								>
							</div>
						</div>

						<div class="rounded-xl bg-[#141416] p-3.5 text-[12px] leading-relaxed text-[#98989d]">
							<div class="font-semibold text-white">Expected Value (EV dalam R)</div>
							<div class="mt-1.5 rounded-lg bg-[#1c1c1e] px-2.5 py-1.5 text-[11px] text-[#64d2ff]">
								EV = (Win Prob × Reward) - (Loss Prob × Risk)
							</div>
							<p class="mt-2">
								1R berarti jumlah rugi maksimal jika terkena Stop Loss. Nilai EV positif menandakan
								rasio peluang dan target masih menguntungkan secara matematis dalam banyak sampel
								transaksi.
							</p>
						</div>
					</div>
				</div>
			</section>

			<!-- Delta OI & Divergence & SFP -->
			<section
				class="flex flex-col gap-3 rounded-2xl border border-white/[0.08] bg-[#1c1c1e] p-4 sm:p-5"
			>
				<h2 class="text-[16px] font-semibold text-white">
					Membaca Open Interest, divergensi, dan SFP
				</h2>

				<div class="overflow-x-auto rounded-xl border border-white/[0.08]">
					<table class="w-full text-left text-[12px]">
						<thead class="bg-[#141416] text-[11px] text-[#8e8e93]">
							<tr>
								<th class="px-3.5 py-2 font-medium">Perubahan pasar</th>
								<th class="px-3.5 py-2 font-medium">Status</th>
								<th class="px-3.5 py-2 font-medium">Arti praktis</th>
							</tr>
						</thead>
						<tbody class="divide-y divide-white/[0.06]">
							{#each oiMatrix as item (item.label)}
								<tr>
									<td class="px-3.5 py-2.5 font-medium whitespace-nowrap text-white">
										{item.cond}
									</td>
									<td class="px-3.5 py-2.5 whitespace-nowrap">
										<span class="rounded-md px-2 py-0.5 text-[11px] font-semibold {item.color}">
											{item.label}
										</span>
									</td>
									<td class="px-3.5 py-2.5 text-[#98989d]">{item.meaning}</td>
								</tr>
							{/each}
						</tbody>
					</table>
				</div>

				<div class="grid grid-cols-1 gap-2.5 md:grid-cols-2">
					<div class="rounded-xl bg-[#141416] p-3.5 text-[12px] leading-relaxed text-[#98989d]">
						<div class="font-semibold text-white">Divergensi RSI (reguler dan hidden)</div>
						<p class="mt-1">
							Divergensi reguler muncul saat harga mencetak puncak/dasar baru tetapi RSI tidak ikut
							menembus, memberi peringatan arah bisa berbalik. Divergensi hidden muncul saat RSI
							turun jauh tetapi struktur harga tetap membentuk higher low (tanda tren naik
							berpeluang lanjut), atau kebalikannya pada tren turun.
						</p>
					</div>
					<div class="rounded-xl bg-[#141416] p-3.5 text-[12px] leading-relaxed text-[#98989d]">
						<div class="font-semibold text-white">SFP (Sweep / Fakeout)</div>
						<p class="mt-1">
							Harga sempat menembus swing high atau swing low dengan sumbu panjang untuk mengambil
							order stop loss, lalu candle ditutup kembali di dalam rentang sebelumnya. Halaman
							Signal menampilkan status ini agar kamu tidak mengejar breakout palsu.
						</p>
					</div>
				</div>

				<div class="rounded-xl bg-[#141416] p-3.5 text-[12px] leading-relaxed text-[#98989d]">
					Halaman Signal juga menarik kartu <b class="text-white"
						>ICT Bias, Key Levels & Zona Chart</b
					>
					yang sama persis dengan overlay di chart: EQ 50%, Draw on Liquidity, PDH/PDL/DO, PWH/PWL/WO,
					serta zona FVG dan Order Block terdekat yang belum termitigasi.
				</div>
			</section>

			<!-- Risk Rules -->
			<section
				class="flex flex-col gap-2.5 rounded-2xl border border-white/[0.08] bg-[#1c1c1e] p-4 sm:p-5"
			>
				<h2 class="text-[16px] font-semibold text-white">Aturan risiko dasar</h2>
				<div class="flex flex-col gap-2 text-[12px] leading-relaxed text-[#d1d1d6]">
					<div class="flex items-start gap-2.5">
						<CheckCircle2 class="mt-0.5 h-4 w-4 shrink-0 text-[#30d158]" aria-hidden="true" />
						<span>
							Batasi risiko per transaksi maksimal 1% sampai 2% dari saldo. Gunakan kalkulator
							<b>Size & Risk</b> di kartu Signal untuk menghitung ukuran posisi.
						</span>
					</div>
					<div class="flex items-start gap-2.5">
						<CheckCircle2 class="mt-0.5 h-4 w-4 shrink-0 text-[#30d158]" aria-hidden="true" />
						<span>
							Pasang Stop Loss langsung di exchange, bukan hanya di ingatan. Pergerakan cepat saat
							berita atau likuidasi massal bisa melampaui harga yang kamu pantau.
						</span>
					</div>
					<div class="flex items-start gap-2.5">
						<CheckCircle2 class="mt-0.5 h-4 w-4 shrink-0 text-[#30d158]" aria-hidden="true" />
						<span>
							Jangan memaksa masuk saat sinyal berstatus WAIT atau NO TRADE. Menahan diri saat pasar
							tidak jelas melindungi modal untuk setup yang lebih rapi.
						</span>
					</div>
				</div>
			</section>
		</div>

		<!-- TAB 3: SCANNER -->
	{:else if activeTab === 'scanner'}
		<div id="panel-scanner" role="tabpanel" class="flex flex-col gap-4">
			<section
				class="flex flex-col gap-3 rounded-2xl border border-white/[0.08] bg-[#1c1c1e] p-4 sm:p-5"
			>
				<div class="flex flex-wrap items-center justify-between gap-2">
					<h2 class="text-[16px] font-semibold text-white">Cara memakai Scanner</h2>
					<a
						href={resolve('/scanner')}
						class="rounded-lg bg-[#30d158]/15 px-2.5 py-1 text-[12px] font-medium text-[#30d158] hover:bg-[#30d158]/25"
					>
						Buka Scanner
					</a>
				</div>

				<p class="text-[13px] leading-relaxed text-[#d1d1d6]">
					Scanner memeriksa 35 pair USDT dengan volume terbesar pada exchange yang sedang aktif,
					lalu menjalankan mesin sinyal di tiap pair agar kamu tidak perlu membuka chart satu per
					satu. Jika auto-refresh aktif, data diperbarui otomatis setiap 30 detik.
				</p>

				<div class="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
					<div class="rounded-xl bg-[#141416] p-3">
						<div class="text-[12px] font-semibold text-white">1. Pilih timeframe</div>
						<p class="mt-1 text-[12px] leading-relaxed text-[#98989d]">
							Sesuaikan dengan gaya tradingmu. Timeframe 15m atau 1h cocok untuk pantauan harian; 4h
							atau 1D lebih cocok untuk arah ayunan besar.
						</p>
					</div>
					<div class="rounded-xl bg-[#141416] p-3">
						<div class="text-[12px] font-semibold text-white">2. Saring hasil</div>
						<p class="mt-1 text-[12px] leading-relaxed text-[#98989d]">
							Gunakan filter LONG, SHORT, atau skor tinggi. Urutkan berdasarkan skor, turnover,
							perubahan 24 jam, atau RSI untuk langsung menemukan kandidat.
						</p>
					</div>
					<div class="rounded-xl bg-[#141416] p-3">
						<div class="text-[12px] font-semibold text-white">3. Verifikasi di chart</div>
						<p class="mt-1 text-[12px] leading-relaxed text-[#98989d]">
							Klik baris pair untuk membuka chartnya secara otomatis (pair emas diarahkan ke Gold
							Chart). Cek zona FVG, Order Block, dan PDH/PWL sebelum mengambil keputusan.
						</p>
					</div>
				</div>

				<div class="rounded-xl bg-[#141416] p-3.5 text-[12px] leading-relaxed text-[#98989d]">
					<b class="text-white">Catatan penting:</b> Scanner membantu menyaring kandidat, bukan perintah
					masuk otomatis. Bila kamu berpindah dari Scanner ke Chart, permintaan scan yang masih berjalan
					akan dibatalkan otomatis agar tampilan chart langsung terbuka cepat.
				</div>
			</section>
		</div>

		<!-- TAB 4: BACKTEST -->
	{:else}
		<div id="panel-backtest" role="tabpanel" class="flex flex-col gap-4">
			<section
				class="flex flex-col gap-3 rounded-2xl border border-white/[0.08] bg-[#1c1c1e] p-4 sm:p-5"
			>
				<div class="flex flex-wrap items-center justify-between gap-2">
					<h2 class="text-[16px] font-semibold text-white">Cara kerja Backtest Simulator</h2>
					<a
						href={resolve('/backtest')}
						class="rounded-lg bg-[#0a84ff]/15 px-2.5 py-1 text-[12px] font-medium text-[#64d2ff] hover:bg-[#0a84ff]/25"
					>
						Buka Backtest
					</a>
				</div>

				<p class="text-[13px] leading-relaxed text-[#d1d1d6]">
					Backtest berjalan secara walk-forward: di setiap candle masa lalu, sistem hanya membaca
					data sampai candle tersebut (tanpa mengintip candle setelahnya). Satu posisi diuji
					maksimal 36 candle; bila belum menyentuh SL maupun TP, posisi ditutup sebagai timeout.
				</p>

				<div class="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
					<div class="rounded-xl bg-[#141416] p-3">
						<div class="text-[12px] font-semibold text-white">Pair dan Exchange</div>
						<p class="mt-1 text-[12px] leading-relaxed text-[#98989d]">
							Ketik pair apa saja atau klik preset seperti BTC, ETH, SOL, dan Gold (XAU). Pilih
							exchange langsung dari dropdown.
						</p>
					</div>
					<div class="rounded-xl bg-[#141416] p-3">
						<div class="text-[12px] font-semibold text-white">Timeframe</div>
						<p class="mt-1 text-[12px] leading-relaxed text-[#98989d]">
							Pilih 15m, 30m, 1h, 4h, 12h, atau 1D untuk melihat apakah aturan sinyal cocok di irama
							pasar tersebut.
						</p>
					</div>
					<div class="rounded-xl bg-[#141416] p-3">
						<div class="text-[12px] font-semibold text-white">Jumlah candle</div>
						<p class="mt-1 text-[12px] leading-relaxed text-[#98989d]">
							Tersedia 300, 500, atau 1000 candle. Sampel lebih besar biasanya memberi gambaran yang
							lebih stabil.
						</p>
					</div>
					<div class="rounded-xl bg-[#141416] p-3">
						<div class="text-[12px] font-semibold text-white">Min Score</div>
						<p class="mt-1 text-[12px] leading-relaxed text-[#98989d]">
							Default 70 dengan target minimum Risk:Reward 1.5. Menaikkan ambang skor menyaring
							lebih ketat tetapi mengurangi jumlah transaksi.
						</p>
					</div>
				</div>
			</section>

			<section
				class="flex flex-col gap-3 rounded-2xl border border-white/[0.08] bg-[#1c1c1e] p-4 sm:p-5"
			>
				<h2 class="text-[16px] font-semibold text-white">Membaca metrik hasil simulasi</h2>
				<div class="grid grid-cols-1 gap-2.5 md:grid-cols-2">
					<div class="rounded-xl bg-[#141416] p-3 text-[12px] leading-relaxed text-[#98989d]">
						<b class="text-white">Win Rate:</b> persentase transaksi yang ditutup untung. Win rate rendah
						tetap bisa positif jika rasio Risk:Reward rata-rata lebih tinggi dari 1:2.
					</div>
					<div class="rounded-xl bg-[#141416] p-3 text-[12px] leading-relaxed text-[#98989d]">
						<b class="text-white">Profit Factor:</b> total keuntungan dibagi total kerugian. Angka di
						atas 1.0 berarti untung bersih; di bawah 1.0 berarti strategi sedang rugi di periode itu.
					</div>
					<div class="rounded-xl bg-[#141416] p-3 text-[12px] leading-relaxed text-[#98989d]">
						<b class="text-white">Total Return & Expectancy (R):</b> hasil kumulatif dan rata-rata per
						transaksi dalam satuan risiko (R).
					</div>
					<div class="rounded-xl bg-[#141416] p-3 text-[12px] leading-relaxed text-[#98989d]">
						<b class="text-white">Max Drawdown (R):</b> penurunan terbesar dari puncak kurva equity ke
						titik terendahnya. Pakai angka ini untuk menilai seberapa berat risiko beruntun yang harus
						ditahan.
					</div>
				</div>

				<div class="rounded-xl bg-[#141416] p-3.5 text-[12px] leading-relaxed text-[#98989d]">
					<b class="text-white">Simulasi yang lebih jujur:</b> Backtest membentuk timeframe lebih tinggi
					(4x) dari data historis agar filter konflik HTF ikut teruji, menerapkan jeda 3 candle setelah
					posisi rugi, dan memotong estimasi biaya/slippage 0.08% bolak-balik. Funding fee serta lonjakan
					likuidasi ekstrem belum dimodelkan.
				</div>
			</section>
		</div>
	{/if}
</div>
