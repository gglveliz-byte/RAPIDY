import { z } from "zod";

export const deliveryLocationSchema = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
}).strict();

export type DeliveryLocation = z.infer<typeof deliveryLocationSchema>;
