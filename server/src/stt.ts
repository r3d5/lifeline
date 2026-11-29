import Groq, { toFile } from 'groq-sdk'

let groq: Groq | undefined
const STT_MODEL = process.env.STT_MODEL ?? 'whisper-large-v3-turbo'

/** Glasses mic → PCM s16le 16 kHz mono. Wrap it in a WAV header for Whisper. */
export function pcmToWav(pcm: Buffer, sampleRate = 16000): Buffer {
  const h = Buffer.alloc(44)
  h.write('RIFF', 0)
  h.writeUInt32LE(36 + pcm.length, 4)
  h.write('WAVEfmt ', 8)
  h.writeUInt32LE(16, 16)
  h.writeUInt16LE(1, 20) // PCM
  h.writeUInt16LE(1, 22) // mono
  h.writeUInt32LE(sampleRate, 24)
  h.writeUInt32LE(sampleRate * 2, 28)
  h.writeUInt16LE(2, 32)
  h.writeUInt16LE(16, 34)
  h.write('data', 36)
  h.writeUInt32LE(pcm.length, 40)
  return Buffer.concat([h, pcm])
}

/** RMS of s16le samples, 0..1. Lets us skip silent chunks (Whisper invents words in silence). */
export function level(pcm: Buffer): number {
  let sum = 0
  const n = Math.floor(pcm.length / 2)
  for (let i = 0; i < n; i++) {
    const s = pcm.readInt16LE(i * 2) / 32768
    sum += s * s
  }
  return n ? Math.sqrt(sum / n) : 0
}

export async function transcribe(pcm: Buffer, previous = ''): Promise<string> {
  groq ??= new Groq()
  const res = await groq.audio.transcriptions.create({
    file: await toFile(pcmToWav(pcm), 'chunk.wav'),
    model: STT_MODEL,
    language: 'en',
    // Whisper uses the prompt as preceding context, which keeps words split across chunks.
    prompt: previous.slice(-200),
  })
  return res.text.trim()
}
