import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { authMiddleware } from "@/lib/auth/middleware";
import { getSql } from "@/lib/db";

export const LOCATION_SLUGS = ["maashaven", "barendrecht", "amsterdam", "denhaag"] as const;

export const forumLocationSchema = z.enum(LOCATION_SLUGS);
export type ForumLocation = z.infer<typeof forumLocationSchema>;

const profileSchema = z.object({
  username: z.string().trim().min(2).max(40),
  homeLocation: forumLocationSchema.nullable(),
  consentGiven: z.literal(true),
});

const postSchema = z.object({
  location: forumLocationSchema,
  title: z.string().trim().min(3).max(120),
  caption: z.string().trim().min(3).max(2000),
});

const commentSchema = z.object({
  postId: z.string().min(1).max(100),
  body: z.string().trim().min(1).max(1000),
});

type ForumPostRow = {
  id: string;
  location_slug: ForumLocation;
  author_name: string;
  title: string;
  caption: string;
  likes_count: number;
  comments_count: number;
  created_at: Date | string;
};

type ForumCommentRow = {
  id: string;
  author_name: string;
  body: string;
  created_at: Date | string;
};

type ForumProfileRow = {
  username: string;
  email: string;
  home_location: ForumLocation | null;
  consent_given: boolean;
};

function createdAtIso(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

export const listForumPosts = createServerFn({ method: "GET" })
  .validator((input: unknown): { location: ForumLocation } => {
    const parsed = z.object({ location: forumLocationSchema }).safeParse(input);
    if (!parsed.success) throw new Error("Deze SportCity-locatie is niet bekend.");
    return parsed.data;
  })
  .handler(async ({ data }) => {
    const sql = await getSql();
    const rows = await sql.query<ForumPostRow>(
      `SELECT p.id, p.location_slug, p.author_name, p.title, p.caption,
              p.likes_count,
              (SELECT COUNT(*) FROM forum_comments c WHERE c.post_id = p.id)::int AS comments_count,
              p.created_at
       FROM forum_posts p
       WHERE p.location_slug = $1
       ORDER BY p.created_at DESC, p.id`,
      [data.location],
    );
    return rows.map((row) => ({
      id: row.id,
      location: row.location_slug,
      authorName: row.author_name,
      title: row.title,
      caption: row.caption,
      likesCount: Number(row.likes_count),
      commentsCount: Number(row.comments_count),
      createdAt: createdAtIso(row.created_at),
    }));
  });

export const listForumComments = createServerFn({ method: "GET" })
  .validator((input: unknown): { postId: string } => {
    const parsed = z.object({ postId: z.string().min(1).max(100) }).safeParse(input);
    if (!parsed.success) throw new Error("Deze post is niet beschikbaar.");
    return parsed.data;
  })
  .handler(async ({ data }) => {
    const sql = await getSql();
    const rows = await sql.query<ForumCommentRow>(
      `SELECT id, author_name, body, created_at
       FROM forum_comments
       WHERE post_id = $1
       ORDER BY created_at ASC, id`,
      [data.postId],
    );
    return rows.map((row) => ({
      id: row.id,
      authorName: row.author_name,
      body: row.body,
      createdAt: createdAtIso(row.created_at),
    }));
  });

export const listMyForumLikes = createServerFn({ method: "GET" })
  .validator((input: unknown): { location: ForumLocation } => {
    const parsed = z.object({ location: forumLocationSchema }).safeParse(input);
    if (!parsed.success) throw new Error("Deze SportCity-locatie is niet bekend.");
    return parsed.data;
  })
  .middleware([authMiddleware])
  .handler(async ({ context, data }) => {
    const sql = await getSql();
    const rows = await sql.query<{ post_id: string }>(
      `SELECT l.post_id
       FROM forum_likes l
       JOIN forum_posts p ON p.id = l.post_id
       WHERE l.user_id = $1 AND p.location_slug = $2`,
      [context.userId, data.location],
    );
    return rows.map((row) => row.post_id);
  });

export const getMyForumProfile = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const sql = await getSql();
    const rows = await sql.query<ForumProfileRow>(
      `SELECT username, email, home_location, consent_given
       FROM users
       WHERE id = $1`,
      [context.userId],
    );
    const profile = rows[0];
    if (!profile) return null;
    return {
      username: profile.username,
      email: profile.email,
      homeLocation: profile.home_location,
      consentGiven: profile.consent_given,
    };
  });

export const saveMyForumProfile = createServerFn({ method: "POST" })
  .validator((input: unknown) => profileSchema.parse(input))
  .middleware([authMiddleware])
  .handler(async ({ context, data }) => {
    const sql = await getSql();
    const rows = await sql.query<ForumProfileRow>(
      `INSERT INTO users (id, username, email, home_location, consent_given)
       SELECT "id", $2, "email", $3, TRUE
       FROM "user"
       WHERE "id" = $1
       ON CONFLICT (id) DO UPDATE
       SET username = EXCLUDED.username,
           home_location = EXCLUDED.home_location,
           consent_given = TRUE
       RETURNING username, email, home_location, consent_given`,
      [context.userId, data.username, data.homeLocation],
    );
    const profile = rows[0];
    if (!profile) throw new Error("Je account kon niet worden opgeslagen. Probeer het opnieuw.");
    return {
      username: profile.username,
      email: profile.email,
      homeLocation: profile.home_location,
      consentGiven: profile.consent_given,
    };
  });

export const createForumPost = createServerFn({ method: "POST" })
  .validator((input: unknown) => postSchema.parse(input))
  .middleware([authMiddleware])
  .handler(async ({ context, data }) => {
    const sql = await getSql();
    const authors = await sql.query<{ username: string }>(
      `SELECT username FROM users WHERE id = $1 AND consent_given = TRUE`,
      [context.userId],
    );
    const authorName = authors[0]?.username;
    if (!authorName) throw new Error("Maak eerst je account aan en geef toestemming om te posten.");
    const id = crypto.randomUUID();
    const rows = await sql.query<ForumPostRow>(
      `INSERT INTO forum_posts (id, location_slug, user_id, author_name, title, caption)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING id, location_slug, author_name, title, caption, likes_count, created_at,
                 0::int AS comments_count`,
      [id, data.location, context.userId, authorName, data.title, data.caption],
    );
    const post = rows[0];
    if (!post) throw new Error("Je post kon niet worden geplaatst. Probeer het opnieuw.");
    return {
      id: post.id,
      location: post.location_slug,
      authorName: post.author_name,
      title: post.title,
      caption: post.caption,
      likesCount: Number(post.likes_count),
      commentsCount: 0,
      createdAt: createdAtIso(post.created_at),
    };
  });

export const toggleForumLike = createServerFn({ method: "POST" })
  .validator((input: unknown): { postId: string } => {
    const parsed = z.object({ postId: z.string().min(1).max(100) }).safeParse(input);
    if (!parsed.success) throw new Error("Deze post is niet beschikbaar.");
    return parsed.data;
  })
  .middleware([authMiddleware])
  .handler(async ({ context, data }) => {
    const sql = await getSql();
    const allowed = await sql.query<{ id: string }>(
      `SELECT id FROM users WHERE id = $1 AND consent_given = TRUE`,
      [context.userId],
    );
    if (!allowed.length) throw new Error("Maak eerst je account aan om posts te liken.");

    const inserted = await sql.query<{ id: string }>(
      `INSERT INTO forum_likes (id, post_id, user_id)
       VALUES ($1, $2, $3)
       ON CONFLICT (post_id, user_id) DO NOTHING
       RETURNING id`,
      [crypto.randomUUID(), data.postId, context.userId],
    );
    if (inserted.length) {
      const [post] = await sql.query<{ likes_count: number }>(
        `UPDATE forum_posts
         SET likes_count = (SELECT COUNT(*)::int FROM forum_likes WHERE post_id = $1)
         WHERE id = $1
         RETURNING likes_count`,
        [data.postId],
      );
      return { liked: true, likesCount: Number(post?.likes_count ?? 1) };
    }

    await sql.query(
      `DELETE FROM forum_likes WHERE post_id = $1 AND user_id = $2`,
      [data.postId, context.userId],
    );
    const [post] = await sql.query<{ likes_count: number }>(
      `UPDATE forum_posts
       SET likes_count = (SELECT COUNT(*)::int FROM forum_likes WHERE post_id = $1)
       WHERE id = $1
       RETURNING likes_count`,
      [data.postId],
    );
    return { liked: false, likesCount: Number(post?.likes_count ?? 0) };
  });

export const createForumComment = createServerFn({ method: "POST" })
  .validator((input: unknown) => commentSchema.parse(input))
  .middleware([authMiddleware])
  .handler(async ({ context, data }) => {
    const sql = await getSql();
    const authors = await sql.query<{ username: string }>(
      `SELECT username FROM users WHERE id = $1 AND consent_given = TRUE`,
      [context.userId],
    );
    const authorName = authors[0]?.username;
    if (!authorName) throw new Error("Maak eerst je account aan om te reageren.");
    const rows = await sql.query<ForumCommentRow>(
      `INSERT INTO forum_comments (id, post_id, user_id, author_name, body)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id, author_name, body, created_at`,
      [crypto.randomUUID(), data.postId, context.userId, authorName, data.body],
    );
    const comment = rows[0];
    if (!comment) throw new Error("Je reactie kon niet worden geplaatst. Probeer het opnieuw.");
    return {
      id: comment.id,
      authorName: comment.author_name,
      body: comment.body,
      createdAt: createdAtIso(comment.created_at),
    };
  });

export const deleteMyForumAccount = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const sql = await getSql();
    const deleted = await sql.query<{ id: string }>(
      `DELETE FROM "user" WHERE "id" = $1 RETURNING "id"`,
      [context.userId],
    );
    if (!deleted.length) throw new Error("Je account is al verwijderd.");
    return { deleted: true };
  });
