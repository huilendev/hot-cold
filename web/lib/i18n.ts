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
  hint: (left: number) => string;
  hintsTitle: string;
  giveUp: string;
  tryThese: string;
  suggestions: string[];
  answerWas: (answer: string) => string;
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
  error: string;
  lang: string;
  you: string;
  turnRound: string;
  turnHint: (n: number) => string;
  turnGiveUp: string;
  thoughtFor: (s: string) => string;
  closest: string;
  gameName: string;
  noModel: string;
};

const en: Strings = {
  title: "Hot / Cold",
  pitch: "Find the hidden photo.",
  rules: "Describe the hidden photo in your own words. The closer you get, the sharper it looks. You don't need to be precise: name the main thing in a few words and you win.",
  preparing: (s, p) => `The game is getting ready (${p}%): ${s}.`,
  failed: "The game server couldn't start. Try again in a few minutes.",
  start: "Start",
  starting: "Hiding a photo…",
  placeholder: "Describe the hidden photo",
  guess: "Guess",
  guessing: "Searching…",
  hint: (n) => `Ask Le Chonk for a hint (${n} left)`,
  hintsTitle: "Le Chonk's hints",
  giveUp: "Give up",
  tryThese: "Start broad. Is it…",
  suggestions: ["an animal", "food", "a plant", "an object", "a vehicle", "a place"],
  answerWas: (a) => `It was: ${a}.`,
  rankSentence: (r, t) => `Your description put it at #${r} of ${t}. To win, say what it is.`,
  firstGuess: "",
  warmer: "Warmer than before.",
  colder: "Colder than before.",
  same: "Same as before.",
  guessesLeft: (n) => (n === 1 ? "1 guess left" : `${n} guesses left`),
  mosaicLabel: "The hidden photo, pixelated",
  mosaicNote: "Guess what's in the photo: naming the main thing in 1 to 3 words is enough. It gets sharper with every guess.",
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
    "Every turn of the game, step by step: what each model got, what it thought and what came out.",
    "While you play, Mistral Large 4's thinking is shown with the answer blacked out.",
  ],
  noEvents: "Start a round and every step shows up here.",
  revealWon: (n) => (n === 1 ? "Found in 1 guess." : `Found in ${n} guesses.`),
  revealLost: "Out of guesses. This was the photo.",
  revealGaveUp: "This was the photo.",
  copyResult: "Copy result",
  copied: "Copied",
  playAgain: "Play again",
  photoBy: (name) => `Photo: ${name}`,
  mockNote: "Test mode: no backend connected, answers are simulated.",
  error: "The game server didn't answer. Try again in a moment.",
  lang: "Français",
  you: "You",
  turnRound: "New round",
  turnHint: (n) => `Hint ${n}, please`,
  turnGiveUp: "I give up",
  thoughtFor: (s) => `Thought for ${s}`,
  closest: "Closest photos",
  gameName: "Game",
  noModel: "no model",
};

const fr: Strings = {
  title: "Hot / Cold",
  pitch: "Trouve la photo cachée.",
  rules: "Décris la photo cachée avec tes mots. Plus tu t'approches, plus elle devient nette. Pas besoin d'être précis : nomme l'essentiel en quelques mots et tu gagnes.",
  preparing: (s, p) => `Le jeu se prépare (${p} %) : ${s}.`,
  failed: "Le serveur du jeu n'a pas pu démarrer. Réessaie dans quelques minutes.",
  start: "Commencer",
  starting: "Je cache une photo…",
  placeholder: "Décris la photo cachée",
  guess: "Essayer",
  guessing: "Recherche…",
  hint: (n) => `Demander un indice à Le Chonk (encore ${n})`,
  hintsTitle: "Les indices de Le Chonk",
  giveUp: "J'abandonne",
  tryThese: "Commence large. C'est…",
  suggestions: ["un animal", "de la nourriture", "une plante", "un objet", "un véhicule", "un lieu"],
  answerWas: (a) => `C'était : ${a}.`,
  rankSentence: (r, t) => `Ta description l'a placée n° ${r} sur ${t}. Pour gagner, dis ce que c'est.`,
  firstGuess: "",
  warmer: "Plus chaud qu'avant.",
  colder: "Plus froid qu'avant.",
  same: "Pareil qu'avant.",
  guessesLeft: (n) => (n === 1 ? "Il te reste 1 essai" : `Il te reste ${n} essais`),
  mosaicLabel: "La photo cachée, pixelisée",
  mosaicNote: "Devine ce qu'il y a sur la photo : nommer l'essentiel en 1 à 3 mots suffit. Elle devient plus nette à chaque essai.",
  yourPhraseFound: "Ce que ta description a trouvé",
  hintsNote: "Ce sont les photos les plus proches de tes mots. La photo cachée n'en fait pas partie.",
  pickPhoto: "Si l'une ressemble à la photo cachée, touche-la : Clipstral cherchera avec cette photo au lieu des mots. Ça compte comme un essai.",
  photoGuess: "Ressemble à cette photo",
  dupe: "Tu as déjà essayé ça. Change au moins un mot.",
  best: (r) => `Ton meilleur : n° ${r}.`,
  thinking: "Le Chonk réfléchit…",
  yourGuesses: "Tes essais",
  labels: {
    found: "Trouvé",
    burning: "Brûlant",
    hot: "Chaud",
    warm: "Tiède",
    cold: "Froid",
    freezing: "Glacial",
  },
  thermo: "À quel point tu es proche",
  howItWorks: "Comment ça marche",
  close: "Fermer",
  howIntro: [
    "Chaque tour de la partie, étape par étape : ce que chaque modèle a reçu, ce qu'il a pensé et ce qu'il a répondu.",
    "Pendant la partie, la réflexion de Mistral Large 4 s'affiche avec la réponse masquée.",
  ],
  noEvents: "Lance une partie et chaque étape apparaîtra ici.",
  revealWon: (n) => (n === 1 ? "Trouvé en 1 essai." : `Trouvé en ${n} essais.`),
  revealLost: "Plus d'essais. Voici la photo.",
  revealGaveUp: "Voici la photo.",
  copyResult: "Copier le résultat",
  copied: "Copié",
  playAgain: "Rejouer",
  photoBy: (name) => `Photo : ${name}`,
  mockNote: "Mode test : aucun serveur connecté, les réponses sont simulées.",
  error: "Le serveur du jeu n'a pas répondu. Réessaie dans un instant.",
  lang: "English",
  you: "Toi",
  turnRound: "Nouvelle partie",
  turnHint: (n) => `Un indice, s'il te plaît (${n})`,
  turnGiveUp: "J'abandonne",
  thoughtFor: (s) => `A réfléchi ${s}`,
  closest: "Photos les plus proches",
  gameName: "Jeu",
  noModel: "sans modèle",
};

export const STRINGS: Record<Lang, Strings> = { en, fr };

export function formatNumber(n: number, lang: Lang) {
  return n.toLocaleString(lang === "fr" ? "fr-FR" : "en-US");
}
