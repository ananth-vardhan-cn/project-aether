export default function ImagesLoading() {
  return (
    <section className="images-page relative isolate min-h-[70vh]">
      <div className="flex min-h-[70vh] items-center justify-center px-6">
        <div className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.03] px-4 py-2 text-sm font-medium text-foreground/88">
          <span>Loading images</span>
          <span className="inline-flex items-center gap-1" aria-hidden="true">
            {[0, 1, 2].map((index) => (
              <span
                key={index}
                className="h-1.5 w-1.5 animate-pulse rounded-full bg-current"
                style={{ animationDelay: `${index * 180}ms` }}
              />
            ))}
          </span>
        </div>
      </div>
    </section>
  );
}
