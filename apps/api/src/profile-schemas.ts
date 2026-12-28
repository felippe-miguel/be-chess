/** Formato dos campos de perfil, comuns ao registro e ao PATCH /me. */
import { z } from 'zod';

export const displayNameSchema = z
  .string()
  .min(2, 'O nome precisa de pelo menos 2 caracteres.')
  .max(30, 'O nome pode ter no maximo 30 caracteres.')
  .refine((name) => name === name.trim(), 'O nome nao pode ter espacos nas pontas.')
  .refine((name) => !/\p{Cc}/u.test(name), 'O nome nao pode ter caracteres de controle.');

/** O Postgres nao guarda o caractere nulo: recusar aqui evita um 500. */
export const textSchema = z
  .string()
  .refine((text) => !text.includes('\0'), 'Caractere invalido.');

const themeSchema = z.string().regex(/^[a-z0-9-]{1,30}$/, 'Tema invalido.');

export const profilePatchSchema = z.object({
  displayName: displayNameSchema.optional(),
  bio: textSchema
    .pipe(z.string().max(300, 'A bio pode ter no maximo 300 caracteres.'))
    .transform((bio) => (bio === '' ? null : bio))
    .optional(),
  importNames: z
    .array(textSchema.pipe(z.string().min(1).max(60)))
    .max(5)
    .optional(),
  boardTheme: themeSchema.optional(),
  pieceSet: themeSchema.optional(),
  classificationMode: z
    .enum(['classic', 'mentor'], { error: 'Modo de analise invalido.' })
    .optional(),
});
