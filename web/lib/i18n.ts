import { TEMPERATURE_STEPS } from "./heat";
import type { Label, Lang } from "./types";

export type GuessTrend = "first" | "same" | "warmer" | "colder";

type GuessGuidance = {
  advice: Record<Exclude<Label, "found">, string>;
  found: string;
  same: (band: string) => string;
  warmer: string;
  slightlyWarmer: string;
  colder: string;
};

function makeGuessFeedback(labels: Record<Label, string>, guidance: GuessGuidance) {
  return (label: Label, trend: GuessTrend, changedBand: boolean): string => {
    if (label === "found") return guidance.found;
    if (trend === "colder") return guidance.colder;

    const advice = guidance.advice[label];
    if (trend === "warmer") {
      return changedBand ? guidance.warmer : guidance.slightlyWarmer;
    }
    if (trend === "same") return guidance.same(labels[label].toLowerCase());
    return advice;
  };
}

const enLabels: Record<Label, string> = {
  found: "Found it",
  burning: "Burning",
  hot: "Hot",
  warm: "Warm",
  cold: "Cold",
  freezing: "Freezing",
};

const frLabels: Record<Label, string> = {
  found: "Trouvé",
  burning: "Brûlant",
  hot: "Chaud",
  warm: "Tiède",
  cold: "Froid",
  freezing: "Glacial",
};

type Strings = {
  title: string;
  rules: string[];
  roundRules: string[];
  preparing: (status: string, pct: number) => string;
  failed: string;
  start: string;
  starting: string;
  placeholder: string;
  guess: string;
  guessing: string;
  hintButton: (left: number) => string;
  hint: (left: number) => string;
  hintsTitle: string;
  hintLabel: (n: number) => string;
  giveUp: string;
  tryThese: string;
  suggestions: string[];
  answerWas: (answer: string) => string;
  guessFeedback: (label: Label, trend: GuessTrend, changedBand: boolean) => string;
  temperatureReading: (label: Label, step: number) => string;
  bestTemperature: (step: number) => string;
  guessesLeft: (n: number) => string;
  mosaicLabel: string;
  mosaicNote: string;
  yourPhraseFound: string;
  hintsNote: string;
  pickPhoto: string;
  photoGuess: string;
  dupe: string;
  thinking: string;
  yourGuesses: string;
  lastGuess: string;
  labels: Record<Label, string>;
  thermo: string;
  lives: string;
  howItWorks: string;
  activityTitle: string;
  close: string;
  howIntro: string[];
  noEvents: string;
  revealWon: (n: number) => string;
  revealLost: string;
  revealGaveUp: string;
  revealPhoto: string;
  revealing: string;
  endingRound: string;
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
  rules: [
    "Describe the hidden photo in your own words.",
    "Warmer means you’re closer. Each guess sharpens the photo.",
    "Name the main thing in the photo to win.",
    "Stuck? Ask me for a hint.",
    "See what each model did. The answer stays hidden.",
  ],
  roundRules: [
    "Describe the hidden photo.",
    "Warmer means closer. The photo gets clearer as you play.",
    "Name the main subject within 8 guesses to win.",
    "Ask me for up to 3 hints without spending a guess.",
  ],
  preparing: (s, p) => `The game is getting ready (${p}%): ${s}.`,
  failed: "The game server couldn't start. Try again in a few minutes.",
  start: "Start",
  starting: "Hiding a photo…",
  placeholder: "Reply to Le Chonk…",
  guess: "Answer",
  guessing: "Let me think…",
  hintButton: (n) => `Hint (${n})`,
  hint: (n) => `Ask Le Chonk for a hint (${n} left)`,
  hintsTitle: "Le Chonk's hints",
  hintLabel: (n) => `Hint ${n}`,
  giveUp: "Give up",
  tryThese: "Start broad. Is it…",
  suggestions: ["an animal", "food", "a plant", "an object", "a vehicle", "a place"],
  answerWas: (a) => `It was: ${a}.`,
  guessFeedback: makeGuessFeedback(enLabels, {
    advice: {
      freezing: "Try a different category.",
      cold: "Try a different subject.",
      warm: "Keep the strongest detail.",
      hot: "Try a more specific name for the subject.",
      burning: "Name the main thing you see.",
    },
    found: "You found it!",
    same: (band) => `Still ${band}.`,
    warmer: "Getting warmer.",
    slightlyWarmer: "A little warmer.",
    colder: "Colder. Go back to what was working.",
  }),
  temperatureReading: (label, step) => `${enLabels[label]}, ${step} out of ${TEMPERATURE_STEPS}`,
  bestTemperature: (step) => `Best guess reached ${step} out of ${TEMPERATURE_STEPS}`,
  guessesLeft: (n) => (n === 1 ? "1 guess left" : `${n} guesses left`),
  mosaicLabel: "The hidden photo, pixelated",
  mosaicNote: "Guess what's in the photo: naming the main thing in 1 to 3 words is enough. It gets sharper with every guess.",
  yourPhraseFound: "Closest matches to your last guess",
  hintsNote: "The hidden photo stays out of these results.",
  pickPhoto: "Pick a photo to search by image. It uses one guess.",
  photoGuess: "Looks like this photo",
  dupe: "You already tried that. Change at least one word.",
  thinking: "Let me think of a clue…",
  yourGuesses: "Your guesses",
  lastGuess: "Last guess",
  labels: enLabels,
  thermo: "Temperature",
  lives: "Lives",
  howItWorks: "How it works",
  activityTitle: "Round activity",
  close: "Close",
  howIntro: [
    `Clipstral ranks photos for each guess. The higher the hidden photo ranks, the hotter your reading on the ${TEMPERATURE_STEPS}-step thermometer.`,
    "Mistral Large 4 helps check whether you named the subject and writes Le Chonk’s clues. Its reasoning appears in the log with the answer masked during the round.",
  ],
  noEvents: "Start a round and every step shows up here.",
  revealWon: (n) => (n === 1 ? "Found in 1 guess." : `Found in ${n} guesses.`),
  revealLost: "Out of guesses. This was the photo.",
  revealGaveUp: "This was the photo.",
  revealPhoto: "Reveal photo",
  revealing: "Revealing the photo…",
  endingRound: "Ending the round…",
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
  rules: [
    "Décris la photo cachée avec tes mots.",
    "Tu chauffes ! La photo devient plus nette à chaque essai.",
    "Nomme le sujet principal de la photo pour gagner.",
    "Tu bloques ? Demande-moi un indice.",
    "Regarde ce que fait chaque modèle. La réponse reste cachée.",
  ],
  roundRules: [
    "Décris la photo cachée.",
    "Tu chauffes quand tu te rapproches. La photo se précise.",
    "Tu as 8 essais pour nommer le sujet principal.",
    "Tu as droit à 3 indices, sans perdre d’essai.",
  ],
  preparing: (s, p) => `Le jeu se prépare (${p} %) : ${s}.`,
  failed: "Le serveur du jeu n'a pas pu démarrer. Réessaie dans quelques minutes.",
  start: "Commencer",
  starting: "Je cache une photo…",
  placeholder: "Réponds à Le Chonk…",
  guess: "Répondre",
  guessing: "Je réfléchis…",
  hintButton: (n) => `Indice (${n})`,
  hint: (n) => `Demander un indice à Le Chonk (encore ${n})`,
  hintsTitle: "Les indices de Le Chonk",
  hintLabel: (n) => `Indice ${n}`,
  giveUp: "J'abandonne",
  tryThese: "Commence large. C'est…",
  suggestions: ["un animal", "de la nourriture", "une plante", "un objet", "un véhicule", "un lieu"],
  answerWas: (a) => `C'était : ${a}.`,
  guessFeedback: makeGuessFeedback(frLabels, {
    advice: {
      freezing: "Essaie une autre catégorie.",
      cold: "Essaie un autre sujet.",
      warm: "Garde le détail le plus marquant.",
      hot: "Essaie de nommer le sujet plus précisément.",
      burning: "Nomme le sujet principal de la photo.",
    },
    found: "Tu as trouvé !",
    same: (band) => `Toujours ${band}.`,
    warmer: "Tu te rapproches.",
    slightlyWarmer: "Tu te rapproches un peu.",
    colder: "Tu t’éloignes. Reprends ce qui marchait.",
  }),
  temperatureReading: (label, step) => `${frLabels[label]}, ${step} sur ${TEMPERATURE_STEPS}`,
  bestTemperature: (step) => `Meilleur essai à ${step} sur ${TEMPERATURE_STEPS}`,
  guessesLeft: (n) => (n === 1 ? "Il te reste 1 essai" : `Il te reste ${n} essais`),
  mosaicLabel: "La photo cachée, pixelisée",
  mosaicNote: "Devine ce qu'il y a sur la photo : nommer l'essentiel en 1 à 3 mots suffit. Elle devient plus nette à chaque essai.",
  yourPhraseFound: "Photos les plus proches de ton dernier essai",
  hintsNote: "La photo cachée est écartée de ces résultats.",
  pickPhoto: "Choisis une photo pour lancer une recherche par image. Ça compte comme un essai.",
  photoGuess: "Ressemble à cette photo",
  dupe: "Tu as déjà essayé ça. Change au moins un mot.",
  thinking: "Je cherche un indice…",
  yourGuesses: "Tes essais",
  lastGuess: "Dernier essai",
  labels: frLabels,
  thermo: "Température",
  lives: "Vies",
  howItWorks: "Comment ça marche",
  activityTitle: "Journal de la partie",
  close: "Fermer",
  howIntro: [
    `Clipstral classe les photos à chaque essai. Mieux la photo cachée est classée, plus tu montes sur le thermomètre à ${TEMPERATURE_STEPS} niveaux.`,
    "Mistral Large 4 aide à vérifier si tu as nommé le sujet et rédige les indices de Le Chonk. Son raisonnement apparaît dans le journal, avec la réponse masquée pendant la partie.",
  ],
  noEvents: "Lance une partie et chaque étape apparaîtra ici.",
  revealWon: (n) => (n === 1 ? "Trouvé en 1 essai." : `Trouvé en ${n} essais.`),
  revealLost: "Plus d'essais. Voici la photo.",
  revealGaveUp: "Voici la photo.",
  revealPhoto: "Révéler la photo",
  revealing: "La photo se révèle…",
  endingRound: "Fin de la partie…",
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
