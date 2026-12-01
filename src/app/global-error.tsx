"use client";

/** Last-resort error page when even the main layout fails. Plain styles: global CSS is not loaded here. */
export default function GlobalError({ retry }: { error: unknown; retry: () => void }) {
  return (
    <html lang="en">
      <body style={{ fontFamily: "system-ui, sans-serif", margin: 0, minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}>
        <title>Something went wrong · VGR Boutique</title>
        <div style={{ maxWidth: 420, textAlign: "center" }}>
          <h1 style={{ fontSize: 22 }}>Something went wrong</h1>
          <p style={{ color: "#555" }}>The app could not load. Check the internet connection and try again.</p>
          <button
            onClick={() => retry()}
            style={{ height: 48, padding: "0 24px", fontSize: 16, borderRadius: 8, border: "none", background: "#7f1d3a", color: "#fff", cursor: "pointer" }}
          >
            Try again
          </button>
        </div>
      </body>
    </html>
  );
}
