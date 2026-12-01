import { z } from "zod";

const EnvSchema = z.object({
    OPENAI_API_KEY: z.string().min(1).optional(),
    GOOGLE_MAPS_API_KEY: z.string().min(1).optional(),
    NEXT_PUBLIC_GOOGLE_MAPS_API_KEY: z.string().min(1).optional(),
});
export type AppEnv = z.infer<typeof EnvSchema>;


export function getEnv(): AppEnv {
    const parsed = EnvSchema.safeParse({
        OPENAI_API_KEY: process.env.OPENAI_API_KEY,
        GOOGLE_MAPS_API_KEY: process.env.GOOGLE_MAPS_API_KEY,
        NEXT_PUBLIC_GOOGLE_MAPS_API_KEY: process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY,
    })
    if (!parsed.success) {
        throw new Error(`Invalid environment variables: ${JSON.stringify(parsed.error.flatten())}`);
    }
    return parsed.data;
}