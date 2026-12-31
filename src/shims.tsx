// Small standalone replacements for hosting-shell helpers.
export function SafeAreaTopScrim({ backgroundColor }: { backgroundColor?: string }) {
  return (
    <div
      aria-hidden
      style={{
        position: "fixed", top: 0, left: 0, right: 0,
        height: "env(safe-area-inset-top, 0px)",
        background: backgroundColor ?? "transparent",
        zIndex: 60, pointerEvents: "none",
      }}
    />
  );
}

export async function fileToBase64(
  file: File,
): Promise<{ dataBase64: string; mimeType: string }> {
  const buf = new Uint8Array(await file.arrayBuffer());
  let bin = "";
  const chunk = 0x8000;
  for (let i = 0; i < buf.length; i += chunk) {
    bin += String.fromCharCode(...buf.subarray(i, i + chunk));
  }
  return { dataBase64: btoa(bin), mimeType: file.type };
}
