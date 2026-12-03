import type { Label, Lang } from "./types";

type Strings = {
  title: string;
  pitch: string;
  rules: string;
  preparing: (status: string, pct: number) => string;
  failed: string;
  start: string;
  starting: string;
  placeholder: string;
  guess: string;
  guessing: string;
  speak: string;
  stop: string;
  listening: string;
  transcribing: string;
  hint: (left: number) => string;
  hintsTitle: string;
  giveUp: string;
  tryThese: string;
  suggestions: string[];
  rankSentence: (rank: string, total: string) => string;
  firstGuess: string;
  warmer: string;
  colder: string;
  same: string;
  guessesLeft: (n: number) => string;
  mosaicLabel: string;
  mosaicNote: string;
  yourPhraseFound: string;
  hintsNote: string;
  pickPhoto: string;
  photoGuess: string;
  dupe: string;
  best: (r: string) => string;
  thinking: string;
  yourGuesses: string;
  labels: Record<Label, string>;
  thermo: string;
  howItWorks: string;
  close: string;
  howIntro: string[];
  noEvents: string;
  revealWon: (n: number) => string;
  revealLost: string;
  revealGaveUp: string;
  copyResult: string;
  copied: string;
  playAgain: string;
  photoBy: (name: string) => string;
  mockNote: string;
  micBlocked: string;
  voiceFailed: string;
  error: string;
  lang: string;
};

const en: Strings = {
  title: "Hot / Cold",
  pitch: "One photo is hidden among thousands. Describe it until you find it.",
  rules: "Describe the hidden photo in your own words. The closer you get, the sharper it looks. You win when your description puts it in the top 3.",
  preparing: (s, p) => `The game is getting ready (${p}%): ${s}.`,
  failed: "The game server couldn't start. Try again in a few minutes.",
  start: "Start",
  starting: "Hiding a photo…",
  placeholder: "Describe the hidden photo",
  guess: "Guess",
  guessing: "Searching…",
  speak: "Speak",
  stop: "Done",
  listening: "Listening… press Done when you finish",
  transcribing: "Voxtral is listening back…",
  hint: (n) => `Ask Le Chonk for a hint (${n} left)`,
  hintsTitle: "Le Chonk's hints",
  giveUp: "Give up",
  tryThese: "Not sure where to start? Try:",
  suggestions: ["something outdoors", "there's a person", "it's night"],
  rankSentence: (r, t) => `Your description put it at #${r} of ${t}.`,
  firstGuess: "",
  warmer: "Warmer than before.",
  colder: "Colder than before.",
  same: "Same as before.",
  guessesLeft: (n) => (n === 1 ? "1 guess left" : `${n} guesses left`),
  mosaicLabel: "The hidden photo, pixelated",
  mosaicNote: "Gets sharper as you get closer.",
  yourPhraseFound: "What your description found",
  hintsNote: "These photos match your words best. The hidden one isn't among them.",
  pickPhoto: "If one looks like the hidden photo, tap it: Clipstral will search with that photo instead of words. It counts as a guess.",
  photoGuess: "Looks like this photo",
  dupe: "You already tried that. Change at least one word.",
  best: (r) => `Your best: #${r}.`,
  thinking: "Le Chonk is thinking…",
  yourGuesses: "Your guesses",
  labels: {
    found: "Found it",
    burning: "Burning",
    hot: "Hot",
    warm: "Warm",
    cold: "Cold",
    freezing: "Freezing",
  },
  thermo: "How close you are",
  howItWorks: "How it works",
  close: "Close",
  howIntro: [
    "Before you arrived, Clipstral turned every photo into 1,024 numbers. Photos that look alike got similar numbers.",
    "When you guess, Clipstral turns your words into the same kind of numbers and lines up every photo by how close it is. Your score is where the hidden photo lands.",
    "Le Chonk (Mistral Large 4) reads your guesses and talks back, and looks at the photo when you ask for a hint. Voxtral listens when you speak.",
  ],
  noEvents: "Make a guess and every step shows up here.",
  revealWon: (n) => (n === 1 ? "Found in 1 guess." : `Found in ${n} guesses.`),
  revealLost: "Out of guesses. This was the photo.",
  revealGaveUp: "This was the photo.",
  copyResult: "Copy result",
  copied: "Copied",
  playAgain: "Play again",
  photoBy: (name) => `Photo: ${name}`,
  mockNote: "Test mode: no backend connected, answers are simulated.",
  micBlocked: "Microphone access is blocked. Type your guess instead.",
  voiceFailed: "Voxtral couldn't hear that. Try again or type it.",
  error: "The game server didn't answer. Try again in a moment.",
  lang: "Español",
};

const es: Strings = {
  title: "Hot / Cold",
  pitch: "Hay una foto escondida entre miles. Describila hasta encontrarla.",
  rules: "Describí la foto escondida con tus palabras. Cuanto más cerca estés, más nítida se ve. Ganás cuando tu descripción la deja entre las 3 primeras.",
  preparing: (s, p) => `El juego se está preparando (${p}%): ${s}.`,
  failed: "El servidor del juego no pudo arrancar. Probá de nuevo en unos minutos.",
  start: "Empezar",
  starting: "Escondiendo una foto…",
  placeholder: "Describí la foto escondida",
  guess: "Probar",
  guessing: "Buscando…",
  speak: "Hablar",
  stop: "Listo",
  listening: "Te escucho… tocá Listo cuando termines",
  transcribing: "Voxtral está transcribiendo…",
  hint: (n) => `Pedirle una pista a Le Chonk (quedan ${n})`,
  hintsTitle: "Pistas de Le Chonk",
  giveUp: "Me rindo",
  tryThese: "¿No sabés por dónde empezar? Probá:",
  suggestions: ["algo al aire libre", "hay una persona", "es de noche"],
  rankSentence: (r, t) => `Tu descripción la dejó en el puesto ${r} de ${t}.`,
  firstGuess: "",
  warmer: "Más caliente que antes.",
  colder: "Más frío que antes.",
  same: "Igual que antes.",
  guessesLeft: (n) => (n === 1 ? "Te queda 1 intento" : `Te quedan ${n} intentos`),
  mosaicLabel: "La foto escondida, pixelada",
  mosaicNote: "Se ve más nítida a medida que te acercás.",
  yourPhraseFound: "Lo que encontró tu descripción",
  hintsNote: "Estas son las fotos que más se parecen a lo que dijiste. La escondida no está entre ellas.",
  pickPhoto: "Si alguna se parece a la escondida, tocala: Clipstral va a buscar con esa foto en lugar de palabras. Cuenta como intento.",
  photoGuess: "Se parece a esta foto",
  dupe: "Eso ya lo probaste. Cambiá al menos una palabra.",
  best: (r) => `Tu mejor: puesto ${r}.`,
  thinking: "Le Chonk está pensando…",
  yourGuesses: "Tus intentos",
  labels: {
    found: "La encontraste",
    burning: "Te quemás",
    hot: "Caliente",
    warm: "Tibio",
    cold: "Frío",
    freezing: "Helado",
  },
  thermo: "Qué tan cerca estás",
  howItWorks: "Cómo funciona",
  close: "Cerrar",
  howIntro: [
    "Antes de que llegaras, Clipstral convirtió cada foto en 1.024 números. Las fotos parecidas quedaron con números parecidos.",
    "Cuando probás una frase, Clipstral la convierte en el mismo tipo de números y ordena todas las fotos según qué tan cerca están. Tu puntaje es el puesto de la foto escondida.",
    "Le Chonk (Mistral Large 4) lee tus intentos y te contesta, y mira la foto cuando le pedís una pista. Voxtral te escucha cuando hablás.",
  ],
  noEvents: "Probá una frase y acá aparece cada paso.",
  revealWon: (n) => (n === 1 ? "La encontraste en 1 intento." : `La encontraste en ${n} intentos.`),
  revealLost: "Se terminaron los intentos. Esta era la foto.",
  revealGaveUp: "Esta era la foto.",
  copyResult: "Copiar resultado",
  copied: "Copiado",
  playAgain: "Jugar otra vez",
  photoBy: (name) => `Foto: ${name}`,
  mockNote: "Modo de prueba: no hay backend conectado, las respuestas son simuladas.",
  micBlocked: "El micrófono está bloqueado. Escribí tu intento.",
  voiceFailed: "Voxtral no te entendió. Probá de nuevo o escribilo.",
  error: "El servidor del juego no respondió. Probá de nuevo en un momento.",
  lang: "English",
};

export const STRINGS: Record<Lang, Strings> = { en, es };

export function formatNumber(n: number, lang: Lang) {
  return n.toLocaleString(lang === "es" ? "es-AR" : "en-US");
}
