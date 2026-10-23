<script lang="ts">
	import { Card, CardHeader, CardTitle, CardContent } from '$lib/components/ui/card';
	import { Badge } from '$lib/components/ui/badge';
	import {
		BookOpen,
		ArrowUpRight,
		ArrowDownRight,
		PauseCircle,
		ShieldAlert,
		Sparkles,
		Layers,
		CheckCircle2,
		AlertTriangle,
		TrendingUp,
		ShieldCheck,
		Crosshair,
		Target,
		Zap
	} from 'lucide-svelte';
</script>

<svelte:head>
	<title>SANDX — Playbook & Methodology Guide</title>
</svelte:head>

<div class="flex flex-col gap-6 max-w-5xl mx-auto pb-12">
	<!-- Page Title & Header -->
	<div class="flex flex-col gap-2 border-b border-zinc-800 pb-5">
		<div class="flex items-center gap-2 text-sky-400 font-mono text-xs font-semibold">
			<BookOpen class="h-4 w-4" />
			<span>SANDX PLAYBOOK & METHODOLOGY</span>
		</div>
		<h1 class="text-2xl sm:text-3xl font-bold tracking-tight text-zinc-100">
			Panduan Pengguna & Cara Membaca Sinyal
		</h1>
		<p class="text-sm text-zinc-400 max-w-3xl leading-relaxed">
			Terminal ini dirancang dengan pendekatan kuantitatif dan order flow institusional. Panduan ini menjelaskan cara menafsirkan sinyal trading, indikator smart money, dan aturan manajemen risiko agar trading Anda disiplin dan memiliki edge probabilitas tinggi.
		</p>
	</div>

	<!-- Section 1: Membaca Sinyal Utama -->
	<section class="flex flex-col gap-3">
		<div class="flex items-center gap-2">
			<div class="flex h-6 w-6 items-center justify-center rounded bg-zinc-800 text-zinc-100 font-bold text-xs">
				1
			</div>
			<h2 class="text-lg font-bold text-zinc-100">4 Status Sinyal Utama</h2>
		</div>

		<div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
			<Card class="border-emerald-500/30 bg-zinc-900/60">
				<CardContent class="flex flex-col gap-2 p-3.5">
					<div class="flex items-center justify-between">
						<Badge variant="emerald" class="font-bold">LONG</Badge>
						<ArrowUpRight class="h-4 w-4 text-emerald-400" />
					</div>
					<div class="font-semibold text-xs text-zinc-200 mt-1">Beli / Posisi Naik</div>
					<p class="text-[11px] text-zinc-400 leading-relaxed">
						Setup terkonfirmasi. Tren naik, momentum, dan struktur pasar selaras. Masuk pada harga <b>Entry</b>, pasang <b>SL</b> dan <b>TP</b> yang ditentukan.
					</p>
				</CardContent>
			</Card>

			<Card class="border-rose-500/30 bg-zinc-900/60">
				<CardContent class="flex flex-col gap-2 p-3.5">
					<div class="flex items-center justify-between">
						<Badge variant="rose" class="font-bold">SHORT</Badge>
						<ArrowDownRight class="h-4 w-4 text-rose-400" />
					</div>
					<div class="font-semibold text-xs text-zinc-200 mt-1">Jual / Posisi Turun</div>
					<p class="text-[11px] text-zinc-400 leading-relaxed">
						Setup terkonfirmasi. Tren turun, momentum bearish, dan struktur penembusan level support selaras.
					</p>
				</CardContent>
			</Card>

			<Card class="border-amber-500/30 bg-zinc-900/60">
				<CardContent class="flex flex-col gap-2 p-3.5">
					<div class="flex items-center justify-between">
						<Badge variant="amber" class="font-bold">WAIT</Badge>
						<PauseCircle class="h-4 w-4 text-amber-400" />
					</div>
					<div class="font-semibold text-xs text-zinc-200 mt-1">Tunggu Konfirmasi</div>
					<p class="text-[11px] text-zinc-400 leading-relaxed">
						Tren ada, namun harga sedang berada di tengah zona (bukan di area pullback atau breakout yang aman). Menunggu konfirmasi candle berikutnya.
					</p>
				</CardContent>
			</Card>

			<Card class="border-zinc-800 bg-zinc-900/60">
				<CardContent class="flex flex-col gap-2 p-3.5">
					<div class="flex items-center justify-between">
						<Badge variant="secondary" class="font-bold text-zinc-400">NO TRADE</Badge>
						<ShieldAlert class="h-4 w-4 text-zinc-400" />
					</div>
					<div class="font-semibold text-xs text-zinc-200 mt-1">Dilarang Masuk Posisi</div>
					<p class="text-[11px] text-zinc-400 leading-relaxed">
						Sistem menolak setup karena risiko tinggi: konflik tren HTF, volatilitas ekstrem, atau Quality Score di bawah ambang batas minimum.
					</p>
				</CardContent>
			</Card>
		</div>
	</section>

	<!-- Section 2: Metrik Eksekusi & Kuantiatif -->
	<section class="flex flex-col gap-3">
		<div class="flex items-center gap-2">
			<div class="flex h-6 w-6 items-center justify-center rounded bg-zinc-800 text-zinc-100 font-bold text-xs">
				2
			</div>
			<h2 class="text-lg font-bold text-zinc-100">Cara Membaca Metrik Sinyal</h2>
		</div>

		<div class="grid grid-cols-1 md:grid-cols-3 gap-3.5">
			<Card class="border-zinc-800/80 bg-zinc-900/50">
				<CardHeader class="pb-2">
					<CardTitle class="text-zinc-200 normal-case font-bold text-sm">Quality Score (0 - 100)</CardTitle>
				</CardHeader>
				<CardContent class="text-[11px] text-zinc-400 space-y-2">
					<p>
						Skor pembobotan multi-faktor sesuai formula PRD:
					</p>
					<ul class="list-disc list-inside space-y-1 text-zinc-300 font-mono">
						<li>Trend (EMA 20/50/200): 20%</li>
						<li>Market Structure (BOS/HH/HL): 20%</li>
						<li>Momentum (RSI & Divergence): 15%</li>
						<li>Volume (RVol & Session): 15%</li>
						<li>Derivatives (OI & Funding): 10%</li>
						<li>Volatility & HTF Consensus: 20%</li>
					</ul>
					<div class="rounded bg-zinc-800/80 p-2 text-zinc-300 font-mono text-[10px] mt-2">
						⭐ <b>Skor ≥ 70:</b> Setup A+ Prima<br/>
						⚠️ <b>Skor 50-69:</b> Cukup, butuh konfirmasi<br/>
						⛔ <b>Skor &lt; 50:</b> Dilarang trade
					</div>
				</CardContent>
			</Card>

			<Card class="border-zinc-800/80 bg-zinc-900/50">
				<CardHeader class="pb-2">
					<CardTitle class="text-zinc-200 normal-case font-bold text-sm">Expected Value (EV in R)</CardTitle>
				</CardHeader>
				<CardContent class="text-[11px] text-zinc-400 space-y-2">
					<p>
						Harapan keuntungan matematis per 1 unit risiko ($1R$) berdasarkan probabilitas:
					</p>
					<div class="rounded bg-zinc-950 p-2 text-sky-400 font-mono text-[11px] border border-zinc-800">
						EV = (Win Prob × Reward) - (Loss Prob × Risk)
					</div>
					<p>
						Jika EV bernilai positif (misal: <b>+0.85R</b>), strategi ini terbukti secara matematis menghasilkan profit jangka panjang dalam 100+ transaksi.
					</p>
				</CardContent>
			</Card>

			<Card class="border-zinc-800/80 bg-zinc-900/50">
				<CardHeader class="pb-2">
					<CardTitle class="text-zinc-200 normal-case font-bold text-sm">Level Eksekusi (Entry / SL / TP)</CardTitle>
				</CardHeader>
				<CardContent class="text-[11px] text-zinc-400 space-y-2">
					<div class="flex items-center gap-2 text-sky-400">
						<Crosshair class="h-3.5 w-3.5" /> <b>Entry:</b> Titik masuk posisi terbaik.
					</div>
					<div class="flex items-center gap-2 text-rose-400">
						<ShieldAlert class="h-3.5 w-3.5" /> <b>Stop Loss:</b> Level pembatalan (invalidation point) berbasis swing level + buffer ATR.
					</div>
					<div class="flex items-center gap-2 text-emerald-400">
						<Target class="h-3.5 w-3.5" /> <b>Take Profit:</b> Target keuntungan minimal 2R (Risk:Reward 1:2).
					</div>
					<p class="text-[10px] text-zinc-500 italic pt-1">
						*Jangan pernah menggeser SL menjauhi harga.
					</p>
				</CardContent>
			</Card>
		</div>
	</section>

	<!-- Section 3: Smart Money & Institutional Order Flow -->
	<section class="flex flex-col gap-3">
		<div class="flex items-center gap-2">
			<div class="flex h-6 w-6 items-center justify-center rounded bg-zinc-800 text-zinc-100 font-bold text-xs">
				3
			</div>
			<h2 class="text-lg font-bold text-zinc-100">Indikator Smart Money & Order Flow</h2>
		</div>

		<Card class="border-zinc-800/80 bg-zinc-900/50">
			<CardContent class="p-4 sm:p-5 flex flex-col gap-4 text-xs">
				<!-- Delta OI Matrix Table -->
				<div>
					<h3 class="font-bold text-zinc-100 text-sm flex items-center gap-2 mb-2">
						<Sparkles class="h-4 w-4 text-sky-400" />
						1. Matriks Delta Open Interest (OI) vs Harga
					</h3>
					<p class="text-zinc-400 mb-3 text-[11px]">
						Kripto bergerak karena likuiditas derivatif. Melihat perubahan Open Interest bersamaan dengan pergerakan harga membedakan tren sejati dari jebakan.
					</p>

					<div class="overflow-x-auto rounded-lg border border-zinc-800 font-mono text-[11px]">
						<table class="w-full text-left">
							<thead class="bg-zinc-950 text-zinc-400 border-b border-zinc-800 text-[10px] uppercase">
								<tr>
									<th class="p-2.5">Kondisi</th>
									<th class="p-2.5">Klasifikasi</th>
									<th class="p-2.5">Artinya Bagi Trader</th>
								</tr>
							</thead>
							<tbody class="divide-y divide-zinc-800/60 text-zinc-300">
								<tr class="hover:bg-zinc-850/50">
									<td class="p-2.5 font-bold text-emerald-400">Harga ▲ + OI ▲</td>
									<td class="p-2.5"><Badge variant="emerald">LONG BUILDUP</Badge></td>
									<td class="p-2.5 text-zinc-300">Pembeli agresif membuka posisi baru dengan modal segar. Tren naik sangat sehat.</td>
								</tr>
								<tr class="hover:bg-zinc-850/50">
									<td class="p-2.5 font-bold text-amber-400">Harga ▲ + OI ▼</td>
									<td class="p-2.5"><Badge variant="amber">SHORT SQUEEZE</Badge></td>
									<td class="p-2.5 text-zinc-300">Harga naik karena short seller terkena cut loss / likuidasi, bukan uang baru. Kenaikan rapuh dan rawan dump.</td>
								</tr>
								<tr class="hover:bg-zinc-850/50">
									<td class="p-2.5 font-bold text-rose-400">Harga ▼ + OI ▲</td>
									<td class="p-2.5"><Badge variant="rose">SHORT BUILDUP</Badge></td>
									<td class="p-2.5 text-zinc-300">Penjual agresif membuka posisi short baru. Tekanan jual kuat dan tren turun berlanjut.</td>
								</tr>
								<tr class="hover:bg-zinc-850/50">
									<td class="p-2.5 font-bold text-amber-400">Harga ▼ + OI ▼</td>
									<td class="p-2.5"><Badge variant="secondary">LONG LIQUIDATION</Badge></td>
									<td class="p-2.5 text-zinc-300">Long seller terkena likuidasi panik (*flush out*). Tanda potensi dasar harga (*exhaustion bottom*).</td>
								</tr>
							</tbody>
						</table>
					</div>
				</div>

				<div class="border-t border-zinc-800/80 my-1"></div>

				<!-- RSI Divergence -->
				<div>
					<h3 class="font-bold text-zinc-100 text-sm flex items-center gap-2 mb-2">
						<TrendingUp class="h-4 w-4 text-emerald-400" />
						2. Divergensi RSI (Hidden vs Regular)
					</h3>
					<div class="grid grid-cols-1 md:grid-cols-2 gap-3 text-[11px]">
						<div class="rounded-lg border border-emerald-500/20 bg-emerald-950/10 p-3">
							<span class="font-bold text-emerald-400">Hidden Bullish Divergence (Kelanjutan Tren)</span>
							<p class="text-zinc-300 mt-1">
								Harga mencetak <b>Higher Low</b>, namun RSI anjlok mencetak <b>Lower Low</b>. Ini membuktikan tekanan jual sudah habis, sementara struktur harga bertahan kuat. Sinyal kelanjutan tren naik dengan akurasi tertinggi!
							</p>
						</div>
						<div class="rounded-lg border border-rose-500/20 bg-rose-950/10 p-3">
							<span class="font-bold text-rose-400">Regular Bearish Divergence (Pembalikan Arah)</span>
							<p class="text-zinc-300 mt-1">
								Harga menembus rekor harga tertinggi (<b>Higher High</b>), namun RSI gagal mengimbangi dan mencetak <b>Lower High</b>. Peringatan kelelahan pembeli (*momentum exhaustion*) dan sinyal waspada koreksi tajam.
							</p>
						</div>
					</div>
				</div>

				<div class="border-t border-zinc-800/80 my-1"></div>

				<!-- SFP & FVG -->
				<div>
					<h3 class="font-bold text-zinc-100 text-sm flex items-center gap-2 mb-2">
						<Target class="h-4 w-4 text-sky-400" />
						3. Liquidity Sweeps (SFP) & Fair Value Gaps (FVG)
					</h3>
					<div class="grid grid-cols-1 md:grid-cols-2 gap-3 text-[11px]">
						<div class="rounded-lg border border-zinc-800 bg-zinc-950/60 p-3">
							<span class="font-bold text-zinc-200">Swing Failure Pattern (SFP)</span>
							<p class="text-zinc-400 mt-1">
								Trik favorit bandar/market maker: harga menembus level Swing High/Low dengan ekor lilin (*wick*) panjang untuk memicu stop loss ritel, kemudian ditutup kembali di dalam rentang harga (*fakeout*). Terminal langsung mendeteksi pola ini agar Anda tidak terjebak.
							</p>
						</div>
						<div class="rounded-lg border border-zinc-800 bg-zinc-950/60 p-3">
							<span class="font-bold text-zinc-200">Fair Value Gap (FVG)</span>
							<p class="text-zinc-400 mt-1">
								Celah ketidakseimbangan harga 3 candle. Harga sering kali tertarik kembali ke level <b>50% Consequent Encroachment (CE)</b> untuk menyeimbangkan order sebelum melanjutkan tren.
							</p>
						</div>
					</div>
				</div>
			</CardContent>
		</Card>
	</section>

	<!-- Section 4: Golden Rules Manajemen Risiko -->
	<section class="flex flex-col gap-3">
		<div class="flex items-center gap-2">
			<div class="flex h-6 w-6 items-center justify-center rounded bg-zinc-800 text-zinc-100 font-bold text-xs">
				4
			</div>
			<h2 class="text-lg font-bold text-zinc-100">Aturan Emas Manajemen Risiko</h2>
		</div>

		<div class="rounded-xl border border-zinc-800 bg-zinc-900/50 p-4 sm:p-5 flex flex-col gap-3 text-xs text-zinc-300">
			<div class="flex items-start gap-3">
				<CheckCircle2 class="h-4 w-4 text-emerald-400 shrink-0 mt-0.5" />
				<div>
					<b class="text-zinc-100">Risiko Maksimal 1% - 2% Modal per Trade:</b>
					<span class="text-zinc-400"> Jika modal akun Anda $1,000, jangan pernah merelakan rugi lebih dari $10 - $20 pada satu posisi trading jika terkena Stop Loss.</span>
				</div>
			</div>

			<div class="flex items-start gap-3">
				<CheckCircle2 class="h-4 w-4 text-emerald-400 shrink-0 mt-0.5" />
				<div>
					<b class="text-zinc-100">Selalu Pasang Stop Loss di Bursa:</b>
					<span class="text-zinc-400"> Jangan gunakan *mental stop loss*. Pasar kripto dapat bergerak 5-10% dalam hitungan detik saat ada berita mengejutkan atau likuidasi berantai.</span>
				</div>
			</div>

			<div class="flex items-start gap-3">
				<CheckCircle2 class="h-4 w-4 text-emerald-400 shrink-0 mt-0.5" />
				<div>
					<b class="text-zinc-100">Patuhi Sinyal NO TRADE & WAIT:</b>
					<span class="text-zinc-400"> Tidak berada dalam posisi (*sitting in cash*) adalah sebuah posisi aktif. Jangan memaksakan diri masuk saat konsensus pasar sedang *mixed* atau *choppy*.</span>
				</div>
			</div>
		</div>
	</section>
</div>
