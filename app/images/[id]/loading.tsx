export default function ImageDetailLoading() {
  return (
    <section className="fixed inset-0 z-[210] flex items-center justify-center bg-black/70 px-6 backdrop-blur-[1px]">
        <div className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-[#0b0b0b]/90 px-4 py-2 text-sm font-medium text-white/88 shadow-[0_20px_80px_rgba(0,0,0,0.45)]">
          <span>Loading image</span>
          <span className="inline-flex items-center gap-1" aria-hidden="true">
            {[0, 1, 2].map((index) => (
              <span
                key={index}
                className="h-1.5 w-1.5 rounded-full bg-current animate-pulse"
                style={{ animationDelay: `${index * 180}ms` }}
              />
            ))}
          </span>
        </div>
    </section>
  );
}
