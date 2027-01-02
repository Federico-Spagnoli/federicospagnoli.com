// ─────────────────────────────────────────────────────────────
//  TUTTO IL CONTENUTO DEL SITO È QUI. È un CV: solo fatti, frasi corte.
//  I campi lasciati vuoti ("") non compaiono nella pagina.
//  Cerca "TODO" per i dati che mancano ancora.
// ─────────────────────────────────────────────────────────────

export const links = {
  email: "federico@federicospagnoli.com",
  github: "https://github.com/Federico-Spagnoli",
  linkedin: "https://www.linkedin.com/in/federico-spagnoli-82a3663a2/",
  instagram: "https://www.instagram.com/fedeespagnoli/",
  tiktok: "https://www.tiktok.com/@spagnolifederico07",
  x: "https://x.com/FedeSpa",
  cv: "", // TODO: metti il CV in /public/cv.pdf e scrivi qui "/cv.pdf"
};

export const profile = {
  name: "Federico Spagnoli",
  about: "Computer and data science developer. Now I'm studying economics and data analysis. My dream is to become a data strategist.",
};

export type Row = { title: string; place?: string; period?: string; text?: string; url?: string; image?: string; alt?: string; open?: string };

// Dal più recente al più vecchio
export const career: Row[] = [
  {
    title: "Economics and Data Analysis",
    place: "University of Brescia",
    period: "2026 – now",
    text: "Bachelor's degree. How markets work, and how to read them in the data.",
  },
  {
    title: "Resort entertainer",
    place: "Luxury holiday resort, abroad", // TODO: nome del villaggio e paese
    period: "Summer 2026",
    text: "A season on the entertainment team, living and working far from home.",
  },
  {
    title: "Computer Science diploma",
    place: "ITIS Castelli, Brescia",
    period: "2026",
    text: "Technical high school. Where I learned to program.",
  },
];

export const projects: Row[] = [ // con `image` diventano schede grandi, che si aprono in anteprima; `open` è il pulsante
  {
    title: "Polaris",
    period: "2027",
    text: "A calendar made for studying. Say how many hours you need and by when, and it finds the time.",
    url: "/labs/polaris",
    image: "/polaris-plan.webp",
    alt: "Polaris on a computer: six hours of statistics finding their place in the week",
    open: "Open Polaris",
  },
  {
    title: "Stella",
    period: "2027",
    text: "One challenge a day, kept with up to three friends around a fire that lights only when everyone is done.",
    url: "/labs/stella",
    image: "/stella.webp",
    alt: "Stella: four penguins around a lit campfire, under the northern lights",
    open: "Open Stella",
  },
  {
    title: "This site",
    period: "2026",
    text: "Designed and written from scratch with Astro and TypeScript.",
    url: "https://github.com/Federico-Spagnoli/federicospagnoli.com",
    image: "/site.webp",
    alt: "The opening of this site: the name rising behind the pyramids of Giza",
    open: "See the code",
  },
  {
    title: "Traveler",
    period: "2027",
    text: "A fantasy novel in English, inspired by Genshin Impact. Two travelers, seven countries in the sky, and a road no one has ever finished.",
    url: "/traveler",
    image: "/traveler.webp",
    alt: "The cover of Traveler: two travelers look out at a giant tree among floating islands at sunrise",
    open: "Start reading",
  },
  {
    title: "Enactus Italy",
    period: "2026 – 2027",
    text: "Student programme on social entrepreneurship: from the business model canvas to finance, supply chain and impact assessment.", // TODO: il nome e l'idea del progetto della tua squadra
  },
  {
    title: "My hobbies",
    text: "Mountain biking, skiing, swimming and travelling alone.",
  },
];

// La storia di Stella in Polaris, una frase per ogni scena. È lei che parla.
export const stella = [
  { title: "Hi, I'm Stella.", text: "Federico's assistant and mascot. I'm a gentoo penguin, and I come from Antarctica." },
  { title: "Down there you can't see the North Star.", text: "It never rises south of the equator. Everyone up north had one to follow. We didn't." },
  { title: "So I made my own.", text: "It's made of days. Show up and it gets a little brighter. Stop, and it goes dark." },
  { title: "Now I look after Federico's.", text: "And yours, if you like. One small thing a day, and I keep count." },
];
