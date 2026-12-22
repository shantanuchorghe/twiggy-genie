import { readFileSync } from 'node:fs';
import { z } from 'zod';

export const centers = {
  Bengaluru: [12.9716, 77.5946],
  Mumbai: [19.076, 72.8777],
  Delhi: [28.6139, 77.209],
  Hyderabad: [17.385, 78.4867],
  Chennai: [13.0827, 80.2707],
  Pune: [18.5204, 73.8567],
};
export const cities = Object.keys(centers) as [keyof typeof centers, ...(keyof typeof centers)[]];
const diet = z.enum(['veg', 'jain', 'eggetarian', 'nonveg']);
const allergy = z
  .string()
  .trim()
  .toLowerCase()
  .transform((a) => {
    const key = a.replace(/[ -]/g, '_').replace(/s$/, '');
    return (
      (
        {
          milk: 'dairy',
          groundnut: 'peanut',
          soya: 'soy',
          shrimp: 'shellfish',
          prawn: 'shellfish',
          cashew: 'tree_nut',
          almond: 'tree_nut',
          walnut: 'tree_nut',
        } as Record<string, string>
      )[key] ?? key
    );
  })
  .pipe(z.enum(['peanut', 'tree_nut', 'dairy', 'egg', 'gluten', 'shellfish', 'soy', 'nut']));
export const allergies = z
  .array(allergy)
  .max(20)
  .transform((list) => [...new Set(list.flatMap((a) => (a === 'nut' ? ['tree_nut', 'peanut'] : [a])))]);
export const profileSchema = z
  .object({
    city: z.enum(cities),
    diet,
    allergens: allergies.default([]),
    budget: z.int().positive().max(100000).default(500),
    address: z.string().trim().max(200).default(''),
    lat: z.number().min(-90).max(90).optional(),
    lng: z.number().min(-180).max(180).optional(),
  })
  .refine((p) => (p.lat === undefined) === (p.lng === undefined), 'Both coordinates are required');
export type Profile = z.infer<typeof profileSchema>;
export const restaurant = z.object({
  id: z.string(),
  name: z.string(),
  city: z.enum(cities),
  cuisine: z.string(),
  lat: z.number(),
  lng: z.number(),
  is_open: z.boolean(),
  rating: z.number(),
  open_hours: z.string(),
  price_band: z.number(),
});
export const dish = z.object({
  id: z.string(),
  name: z.string(),
  restaurant_id: z.string(),
  price: z.int().positive(),
  rating: z.number(),
  jain_friendly: z.boolean(),
  allergens: z.array(z.string()),
  veg_type: z.enum(['veg', 'egg', 'nonveg']),
  prep_minutes: z.int(),
  spice_level: z.int(),
});
export type Dish = z.infer<typeof dish>;
export type Restaurant = z.infer<typeof restaurant>;
let cache: { restaurants: Restaurant[]; dishes: Dish[] } | undefined;
export function catalog() {
  // Only allowlisted fields cross the data boundary. Descriptions never reach the agent.
  const load = (key: string) =>
    JSON.parse(readFileSync(process.cwd() + '/.data/' + key + '.json', 'utf8'));
  return (cache ??= {
    restaurants: restaurant.array().parse(load('restaurants')),
    dishes: dish.array().parse(load('dishes')),
  });
}
export function allowed(d: Dish, p: Pick<Profile, 'diet' | 'allergens'>) {
  if (p.diet === 'jain' && !d.jain_friendly) return false;
  if (d.veg_type === 'nonveg' && p.diet !== 'nonveg') return false;
  if (d.veg_type === 'egg' && !['nonveg', 'eggetarian'].includes(p.diet)) return false;
  return !d.allergens.some((a) => p.allergens.includes(a));
}
export function travel(r: Restaurant, p: Profile) {
  const [lat, lng] = centers[p.city];
  const rad = Math.PI / 180;
  const a =
    Math.sin((((p.lat ?? lat) - r.lat) * rad) / 2) ** 2 +
    Math.cos(r.lat * rad) *
      Math.cos((p.lat ?? lat) * rad) *
      Math.sin((((p.lng ?? lng) - r.lng) * rad) / 2) ** 2;
  return Math.ceil((6371 * 2 * Math.asin(Math.sqrt(Math.min(1, a))) * 60) / 25);
}
