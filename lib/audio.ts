import { generate } from "./llm";
export async function transcribe(data: Buffer, mimeType: string, hints: string[] = []) {
  const mt = mimeType.split(";")[0] || "audio/webm";
  const r = await generate(
    "You transcribe short voice notes from a market trader in Nigeria. Speech may be English, Nigerian Pidgin or Yoruba, possibly mixed. Transcribe exactly what was said, keeping amounts as spoken. Names that may appear (spell them exactly like this when they sound similar): " + hints.join(", ") + ". Output ONLY the transcription text. If there is no speech, output an empty string.",
    [{ text: "Transcribe this voice note." }, { inlineData: { mimeType: mt, data: data.toString("base64") } }], { temperature: 0 });
  return { text: r.text.trim().replace(/^["“]|["”]$/g, ""), model: r.model, ms: r.ms };
}
