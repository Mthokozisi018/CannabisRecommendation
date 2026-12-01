export default function Loading() {
  return <main className="mx-auto min-h-screen max-w-[1540px] p-6 text-white">
    <div className="mb-6 h-24 animate-pulse rounded-2xl bg-emerald-950/80" />
    <div className="mb-4 h-16 animate-pulse rounded-xl bg-emerald-950/80" />
    {Array.from({ length: 7 }, (_, index) => <div key={index} className="mb-2 h-14 animate-pulse rounded-lg bg-emerald-950/70" />)}
  </main>;
}
