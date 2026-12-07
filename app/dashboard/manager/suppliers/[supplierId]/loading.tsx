export default function Loading() {
  return <main className="mx-auto min-h-screen max-w-[1540px] p-6 text-white">
    <div className="mb-6 h-28 animate-pulse rounded-2xl bg-emerald-950/80" />
    <div className="mb-6 grid gap-3 sm:grid-cols-2 md:grid-cols-5 md:gap-2 min-[1200px]:gap-3">{Array.from({ length: 5 }, (_, index) => <div key={index} className="h-28 animate-pulse rounded-xl bg-emerald-950/80" />)}</div>
    <div className="h-80 animate-pulse rounded-2xl bg-emerald-950/80" />
  </main>;
}
