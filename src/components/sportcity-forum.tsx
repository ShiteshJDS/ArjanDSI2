import { useEffect, useState, type FormEvent } from "react";
import { ArrowLeft, Heart, MapPin, MessageCircle, Plus, Send, UsersRound } from "lucide-react";
import { useServerFn } from "@tanstack/react-start";
import {
  createForumComment,
  createForumPost,
  listForumComments,
  listForumPosts,
  listMyForumLikes,
  toggleForumLike,
  type ForumLocation,
} from "@/lib/forum.functions";
import { SPORTCITY_LOCATIONS } from "@/lib/sportcity-locations";

type ForumPost = {
  id: string;
  location: ForumLocation;
  authorName: string;
  title: string;
  caption: string;
  likesCount: number;
  commentsCount: number;
  createdAt: string;
};

type ForumComment = {
  id: string;
  authorName: string;
  body: string;
  createdAt: string;
};

function friendlyError(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback;
}

function formatDate(value: string): string {
  return new Intl.DateTimeFormat("nl-NL", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}

export function SportCityLocations({ onSelect }: { onSelect: (location: ForumLocation) => void }) {
  return (
    <section className="community-panel" aria-label="SportCity-locaties">
      <div className="community-heading">
        <div className="community-kicker">
          <UsersRound aria-hidden="true" size={16} />
          SportCity Locatieforum
        </div>
        <h2>Vraag het een ander</h2>
        <p>Kies jouw club en vind sporters die ook rustig willen beginnen.</p>
      </div>
      <div className="location-grid">
        {SPORTCITY_LOCATIONS.map((location) => (
          <button
            type="button"
            className="location-card"
            key={location.slug}
            onClick={() => onSelect(location.slug)}
            aria-label={`Open forum voor ${location.name}`}
          >
            <img src={location.image} alt="" className="location-card-image" />
            <span className="location-card-shade" aria-hidden="true" />
            <span className="location-card-copy">
              <span className="location-card-city">
                <MapPin aria-hidden="true" size={14} />
                {location.city}
              </span>
              <span className="location-card-name">{location.name}</span>
              <span className="location-card-open">
                Bekijk gesprekken <span aria-hidden="true">→</span>
              </span>
            </span>
          </button>
        ))}
      </div>
      <p className="community-footnote">
        Ook zonder account kun je alle gesprekken lezen. Een account is alleen nodig om mee te doen.
      </p>
    </section>
  );
}

export function SportCityForum({
  location,
  canWrite,
  onAuthRequired,
  onBackToLocations,
  onOpenChat,
}: {
  location: ForumLocation;
  canWrite: boolean;
  onAuthRequired: () => void;
  onBackToLocations: () => void;
  onOpenChat: () => void;
}) {
  const place = SPORTCITY_LOCATIONS.find((item) => item.slug === location);
  const loadPosts = useServerFn(listForumPosts);
  const loadComments = useServerFn(listForumComments);
  const loadMyLikes = useServerFn(listMyForumLikes);
  const addPost = useServerFn(createForumPost);
  const addComment = useServerFn(createForumComment);
  const changeLike = useServerFn(toggleForumLike);

  const [posts, setPosts] = useState<ForumPost[]>([]);
  const [likedIds, setLikedIds] = useState<Set<string>>(new Set());
  const [expandedPostId, setExpandedPostId] = useState<string | null>(null);
  const [comments, setComments] = useState<ForumComment[]>([]);
  const [commentDraft, setCommentDraft] = useState("");
  const [postTitle, setPostTitle] = useState("");
  const [postCaption, setPostCaption] = useState("");
  const [showPostForm, setShowPostForm] = useState(false);
  const [loading, setLoading] = useState(true);
  const [commentsLoading, setCommentsLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [likeBusy, setLikeBusy] = useState<Set<string>>(new Set());
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    void loadPosts({ data: { location } })
      .then((result) => {
        if (active) setPosts(result);
      })
      .catch((reason: unknown) => {
        if (active) setError(friendlyError(reason, "De gesprekken konden niet worden geladen."));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [loadPosts, location]);

  useEffect(() => {
    let active = true;
    if (!canWrite) {
      setLikedIds(new Set());
      return () => {
        active = false;
      };
    }
    void loadMyLikes({ data: { location } })
      .then((ids) => {
        if (active) setLikedIds(new Set(ids));
      })
      .catch((reason: unknown) => {
        if (active) setError(friendlyError(reason, "Je likes konden niet worden geladen."));
      });
    return () => {
      active = false;
    };
  }, [canWrite, loadMyLikes, location]);

  useEffect(() => {
    let active = true;
    if (!expandedPostId) {
      setComments([]);
      return () => {
        active = false;
      };
    }
    setCommentsLoading(true);
    void loadComments({ data: { postId: expandedPostId } })
      .then((result) => {
        if (active) setComments(result);
      })
      .catch((reason: unknown) => {
        if (active) setError(friendlyError(reason, "De reacties konden niet worden geladen."));
      })
      .finally(() => {
        if (active) setCommentsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [expandedPostId, loadComments]);

  function requireAccount() {
    onAuthRequired();
  }

  async function submitPost(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canWrite) {
      requireAccount();
      return;
    }
    setSubmitting(true);
    setError("");
    try {
      const post = await addPost({
        data: { location, title: postTitle, caption: postCaption },
      });
      setPosts((current) => [post, ...current]);
      setPostTitle("");
      setPostCaption("");
      setShowPostForm(false);
    } catch (reason) {
      setError(friendlyError(reason, "Je post kon niet worden geplaatst. Probeer het opnieuw."));
    } finally {
      setSubmitting(false);
    }
  }

  async function toggleLike(postId: string) {
    if (!canWrite) {
      requireAccount();
      return;
    }
    setLikeBusy((current) => new Set(current).add(postId));
    setError("");
    try {
      const result = await changeLike({ data: { postId } });
      setLikedIds((current) => {
        const next = new Set(current);
        if (result.liked) next.add(postId);
        else next.delete(postId);
        return next;
      });
      setPosts((current) =>
        current.map((post) =>
          post.id === postId ? { ...post, likesCount: result.likesCount } : post,
        ),
      );
    } catch (reason) {
      setError(friendlyError(reason, "Liken lukte niet. Probeer het opnieuw."));
    } finally {
      setLikeBusy((current) => {
        const next = new Set(current);
        next.delete(postId);
        return next;
      });
    }
  }

  async function submitComment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!expandedPostId) return;
    if (!canWrite) {
      requireAccount();
      return;
    }
    const body = commentDraft.trim();
    if (!body) return;
    setSubmitting(true);
    setError("");
    try {
      const comment = await addComment({ data: { postId: expandedPostId, body } });
      setComments((current) => [...current, comment]);
      setPosts((current) =>
        current.map((post) =>
          post.id === expandedPostId ? { ...post, commentsCount: post.commentsCount + 1 } : post,
        ),
      );
      setCommentDraft("");
    } catch (reason) {
      setError(friendlyError(reason, "Je reactie kon niet worden geplaatst. Probeer het opnieuw."));
    } finally {
      setSubmitting(false);
    }
  }

  if (!place) return null;

  return (
    <section className="community-panel forum-panel" aria-label={`Forum ${place.name}`}>
      <div className="forum-toolbar">
        <button type="button" className="forum-back" onClick={onBackToLocations}>
          <ArrowLeft aria-hidden="true" size={17} />
          Terug naar locaties
        </button>
        <button type="button" className="forum-chat-link" onClick={onOpenChat}>
          Chat met Arjan
        </button>
      </div>

      <div className="forum-heading">
        <span className="community-kicker">
          <MapPin aria-hidden="true" size={15} />
          {place.city}
        </span>
        <h2>{place.name}</h2>
      </div>

      <div className="arjan-forum-note">
        <span className="arjan-forum-avatar" aria-hidden="true">
          A
        </span>
        <p>
          Deel hier ervaringen met andere sporters! Voor medisch of dieetadvies verwijs ik je door
          naar een specialist.
        </p>
      </div>

      <div className="forum-actions">
        <p>
          {posts.length} {posts.length === 1 ? "gesprek" : "gesprekken"}
        </p>
        <button
          type="button"
          className="sportcity-button"
          onClick={() => {
            if (!canWrite) {
              requireAccount();
              return;
            }
            setShowPostForm((current) => !current);
          }}
        >
          <Plus aria-hidden="true" size={17} />
          Nieuwe post
        </button>
      </div>

      {showPostForm && (
        <form className="forum-compose" onSubmit={(event) => void submitPost(event)}>
          <label>
            Titel
            <input
              value={postTitle}
              onChange={(event) => setPostTitle(event.target.value)}
              minLength={3}
              maxLength={120}
              required
              placeholder="Waar wil je het over hebben?"
            />
          </label>
          <label>
            Caption / Tekst
            <textarea
              value={postCaption}
              onChange={(event) => setPostCaption(event.target.value)}
              minLength={3}
              maxLength={2000}
              required
              rows={4}
              placeholder="Deel je vraag of ervaring met de club."
            />
          </label>
          <div className="forum-compose-actions">
            <button
              type="button"
              className="forum-secondary-button"
              onClick={() => setShowPostForm(false)}
            >
              Annuleren
            </button>
            <button type="submit" className="sportcity-button" disabled={submitting}>
              <Send aria-hidden="true" size={16} />
              {submitting ? "Plaatsen…" : "Post plaatsen"}
            </button>
          </div>
        </form>
      )}

      {error && (
        <p className="forum-error" role="status">
          {error}
        </p>
      )}

      <div className="forum-feed" aria-live="polite">
        {loading ? (
          <p className="forum-empty">Gesprekken laden…</p>
        ) : posts.length ? (
          posts.map((post) => {
            const expanded = expandedPostId === post.id;
            const liked = likedIds.has(post.id);
            return (
              <article className="forum-post" key={post.id}>
                <div className="forum-post-meta">
                  <span className="forum-author-avatar" aria-hidden="true">
                    {post.authorName.slice(0, 1).toUpperCase()}
                  </span>
                  <span className="forum-author-name">{post.authorName}</span>
                  <span className="forum-meta-dot" aria-hidden="true">
                    ·
                  </span>
                  <time dateTime={post.createdAt}>{formatDate(post.createdAt)}</time>
                </div>
                <button
                  type="button"
                  className="forum-post-title"
                  aria-expanded={expanded}
                  onClick={() => setExpandedPostId(expanded ? null : post.id)}
                >
                  {post.title}
                </button>
                <p className="forum-post-caption">{post.caption}</p>
                <div className="forum-post-actions">
                  <button
                    type="button"
                    className={`forum-action-button ${liked ? "is-liked" : ""}`}
                    aria-pressed={liked}
                    disabled={likeBusy.has(post.id)}
                    onClick={() => void toggleLike(post.id)}
                  >
                    <Heart aria-hidden="true" size={17} fill={liked ? "currentColor" : "none"} />
                    {post.likesCount} {post.likesCount === 1 ? "like" : "likes"}
                  </button>
                  <button
                    type="button"
                    className="forum-action-button"
                    aria-expanded={expanded}
                    onClick={() => setExpandedPostId(expanded ? null : post.id)}
                  >
                    <MessageCircle aria-hidden="true" size={17} />
                    {post.commentsCount} {post.commentsCount === 1 ? "reactie" : "reacties"}
                  </button>
                </div>

                {expanded && (
                  <div className="forum-comments">
                    <h3>Reacties</h3>
                    {commentsLoading ? (
                      <p className="forum-empty">Reacties laden…</p>
                    ) : comments.length ? (
                      comments.map((comment) => (
                        <div className="forum-comment" key={comment.id}>
                          <div className="forum-comment-heading">
                            <strong>{comment.authorName}</strong>
                            <time dateTime={comment.createdAt}>
                              {formatDate(comment.createdAt)}
                            </time>
                          </div>
                          <p>{comment.body}</p>
                        </div>
                      ))
                    ) : (
                      <p className="forum-empty">Nog geen reacties. Jij kunt de eerste zijn.</p>
                    )}
                    {canWrite ? (
                      <form
                        className="forum-comment-form"
                        onSubmit={(event) => void submitComment(event)}
                      >
                        <label className="sr-only" htmlFor={`comment-${post.id}`}>
                          Schrijf een reactie
                        </label>
                        <input
                          id={`comment-${post.id}`}
                          value={commentDraft}
                          onChange={(event) => setCommentDraft(event.target.value)}
                          maxLength={1000}
                          placeholder="Schrijf een reactie…"
                        />
                        <button
                          type="submit"
                          className="forum-send-button"
                          aria-label="Reactie plaatsen"
                          disabled={submitting || !commentDraft.trim()}
                        >
                          <Send aria-hidden="true" size={16} />
                        </button>
                      </form>
                    ) : (
                      <button
                        type="button"
                        className="forum-signup-prompt"
                        onClick={requireAccount}
                      >
                        Maak een account aan om te reageren
                      </button>
                    )}
                  </div>
                )}
              </article>
            );
          })
        ) : (
          <p className="forum-empty">Er zijn nog geen gesprekken op deze locatie.</p>
        )}
      </div>
      <p className="community-footnote forum-privacy-note">
        {canWrite
          ? "Je posts en reacties zijn zichtbaar voor iedereen die dit locatieforum bekijkt."
          : "Je leest mee als gast. Liken, posten en reageren kan met een account en jouw toestemming."}
      </p>
    </section>
  );
}
