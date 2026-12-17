import type { ForumLocation } from "@/lib/forum.functions";

export const SPORTCITY_LOCATIONS: {
  slug: ForumLocation;
  name: string;
  city: string;
  image: string;
}[] = [
  {
    slug: "maashaven",
    name: "SportCity Rotterdam Maashaven",
    city: "Rotterdam",
    image: "/backgrounds/maashaven.jpg",
  },
  {
    slug: "barendrecht",
    name: "SportCity Rotterdam Barendrecht",
    city: "Rotterdam",
    image: "/backgrounds/barendrecht.jpg",
  },
  {
    slug: "amsterdam",
    name: "SportCity Amsterdam Arena",
    city: "Amsterdam",
    image: "/backgrounds/amsterdam.jpg",
  },
  {
    slug: "denhaag",
    name: "SportCity Den Haag Hollands Spoor",
    city: "Den Haag",
    image: "/backgrounds/denhaag.jpg",
  },
];
