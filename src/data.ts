export type TripStatus = "visited" | "planned";

export type Adventure = {
  id: string;
  title: string;
  country: string;
  countryCode: string;
  region: string;
  continent: string;
  coordinates: [number, number];
  date: string;
  status: TripStatus;
  category: string;
  image: string;
  note: string;
  cost: number;
};

export const sampleAdventures: Adventure[] = [
  {
    id: "sample-ladakh",
    title: "Ladakh, above the clouds",
    country: "India",
    countryCode: "IN",
    region: "Ladakh",
    continent: "Asia",
    coordinates: [34.1526, 77.5771],
    date: "2025-08-14",
    status: "planned",
    category: "High altitude",
    image: "/images/ladakh.svg",
    note: "A slow drive across the high desert, with a night beneath the Milky Way.",
    cost: 42000,
  },
  {
    id: "sample-spiti",
    title: "A quiet week in Spiti",
    country: "India",
    countryCode: "IN",
    region: "Spiti Valley",
    continent: "Asia",
    coordinates: [32.2461, 78.0349],
    date: "2025-09-02",
    status: "planned",
    category: "Mountain",
    image: "/images/spiti.svg",
    note: "Monasteries perched on the edge of the sky. Leave room for detours.",
    cost: 36000,
  },
  {
    id: "sample-goa",
    title: "The long way to South Goa",
    country: "India",
    countryCode: "IN",
    region: "South Goa",
    continent: "Asia",
    coordinates: [15.1746, 73.9419],
    date: "2025-11-18",
    status: "planned",
    category: "Coast",
    image: "/images/goa.svg",
    note: "Salt air, empty beaches, and absolutely nowhere to be.",
    cost: 18000,
  },
  {
    id: "sample-munnar",
    title: "Tea trails of Munnar",
    country: "India",
    countryCode: "IN",
    region: "Munnar",
    continent: "Asia",
    coordinates: [10.0889, 77.0595],
    date: "2025-12-05",
    status: "planned",
    category: "Slow travel",
    image: "/images/munnar.svg",
    note: "Wake before the mist lifts and follow the tea pickers uphill.",
    cost: 22000,
  },
];

export const countries = [
  { name: "India", code: "IN", flag: "🇮🇳", continent: "Asia", x: 70, y: 58, lat: 22.9, lon: 79.8 },
  { name: "Japan", code: "JP", flag: "🇯🇵", continent: "Asia", x: 79, y: 43, lat: 36, lon: 138 },
  { name: "Italy", code: "IT", flag: "🇮🇹", continent: "Europe", x: 51, y: 38, lat: 42.8, lon: 12.5 },
  { name: "Iceland", code: "IS", flag: "🇮🇸", continent: "Europe", x: 45, y: 24, lat: 65, lon: -19 },
  { name: "Morocco", code: "MA", flag: "🇲🇦", continent: "Africa", x: 48, y: 49, lat: 31, lon: -7 },
  { name: "Peru", code: "PE", flag: "🇵🇪", continent: "South America", x: 30, y: 70, lat: -9, lon: -75 },
  { name: "New Zealand", code: "NZ", flag: "🇳🇿", continent: "Oceania", x: 87, y: 81, lat: -41, lon: 174 },
  { name: "United States", code: "US", flag: "🇺🇸", continent: "North America", x: 23, y: 39, lat: 39, lon: -98 },
];
