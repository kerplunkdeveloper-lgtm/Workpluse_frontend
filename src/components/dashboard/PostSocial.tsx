"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { Heart, Loader2, MessageCircle, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { announcementsApi, type PostComment, type PostPerson } from "@/lib/api";
import { personInitials } from "@/lib/celebrations";
import AuthenticatedImage from "@/components/ui/AuthenticatedImage";
import Modal from "@/components/ui/Modal";
import type { Notice } from "@/lib/celebrationGroups";

const QUICK_EMOJI = ["❤️", "🎉", "👏", "🙌", "🔥", "😍"];
const errorOf = (err: any, fallback: string) => err?.response?.data?.message || fallback;

function ago(iso: string) {
  const seconds = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (seconds < 60) return "now";
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)}h`;
  if (seconds < 604800) return `${Math.floor(seconds / 86400)}d`;
  return `${Math.floor(seconds / 604800)}w`;
}

function Avatar({ person, className = "h-8 w-8 text-[11px]" }: { person: PostPerson; className?: string }) {
  const initials = <span>{personInitials(person.name)}</span>;
  return (
    <span className={`grid shrink-0 place-items-center overflow-hidden rounded-full bg-indigo-100 font-bold text-indigo-700 ring-2 ring-white ${className}`}>
      {person.photoUrl ? <AuthenticatedImage src={person.photoUrl} alt="" className="h-full w-full object-cover" fallback={initials} /> : initials}
    </span>
  );
}

/**
 * One card can stand for several notices (two birthdays on one day). New likes and comments go to the
 * oldest of them, which stays the same when someone is added later; the card shows the total.
 */
function summarise(items: Notice[]) {
  const anchor = [...items].sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id))[0];
  return {
    anchorId: anchor.id,
    likeCount: items.reduce((sum, item) => sum + (item.likeCount || 0), 0),
    commentCount: items.reduce((sum, item) => sum + (item.commentCount || 0), 0),
    liked: items.some((item) => item.likedByMe),
    likers: items.flatMap((item) => item.likers || []),
  };
}

/** Instagram-style like and comment bar. `children` is the post itself, so it can be double-tapped to like. */
export default function PostSocial({ items, me, celebration, onChanged, children }: {
  items: Notice[];
  me?: string;
  celebration?: boolean;
  onChanged: () => void;
  children: React.ReactNode;
}) {
  const data = summarise(items);
  const [pending, setPending] = useState<boolean | null>(null);
  const [burst, setBurst] = useState(0);
  const [open, setOpen] = useState(false);
  const [comments, setComments] = useState<PostComment[] | null>(null);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [replyTo, setReplyTo] = useState<PostComment | null>(null);
  const liking = useRef(new Set<string>());
  const [likesList, setLikesList] = useState<PostPerson[] | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const listEnd = useRef<HTMLLIElement>(null);
  const ids = items.map((item) => item.id).join(",");

  const liked = pending ?? data.liked;
  const likeCount = data.likeCount + (liked === data.liked ? 0 : liked ? 1 : -1);
  const firstOther = data.likers.find((person) => person.userId !== me);
  const firstName = liked ? "you" : firstOther?.name;
  const others = likeCount - 1;

  // The server has caught up with the tap.
  useEffect(() => {
    if (pending !== null && data.liked === pending) setPending(null);
  }, [data.liked, pending]);

  const loadComments = useCallback(async () => {
    try {
      const lists = await Promise.all(ids.split(",").map((id) => announcementsApi.comments(id)));
      setComments(lists.flatMap((r) => r.data as PostComment[]).sort((a, b) => a.createdAt.localeCompare(b.createdAt)));
    } catch (err) {
      setComments((current) => current ?? []);
      toast.error(errorOf(err, "Could not load comments."));
    }
  }, [ids]);

  // Reloads when a colleague adds a comment while the thread is open.
  useEffect(() => {
    if (open) void loadComments();
  }, [open, data.commentCount, loadComments]);

  const setLike = async (next: boolean) => {
    if (pending !== null || next === liked) return;
    setPending(next);
    try {
      // Unliking clears the like from every notice behind this card.
      const targets = next ? [data.anchorId] : items.filter((item) => item.likedByMe).map((item) => item.id);
      await Promise.all((targets.length ? targets : [data.anchorId]).map((id) => announcementsApi.setLike(id, next)));
      onChanged();
    } catch (err) {
      setPending(null);
      toast.error(errorOf(err, "Could not save your like."));
    }
  };

  // Counted from plain clicks: phones do not fire dblclick reliably.
  const lastTap = useRef(0);
  const tap = (event: React.MouseEvent) => {
    if ((event.target as HTMLElement).closest("button, a, input")) return;
    const second = event.timeStamp - lastTap.current < 350;
    lastTap.current = second ? 0 : event.timeStamp;
    if (!second) return;
    window.getSelection()?.removeAllRanges();
    setBurst((n) => n + 1);
    void setLike(true);
  };

  const send = async (event: React.FormEvent) => {
    event.preventDefault();
    const body = draft.trim();
    if (!body || sending) return;
    setSending(true);
    try {
      // A reply goes to the notice its comment belongs to.
      const res = await announcementsApi.addComment(replyTo?.announcementId ?? data.anchorId, body, replyTo?.id);
      setComments((current) => [...(current || []), res.data]);
      setDraft("");
      setReplyTo(null);
      if (!replyTo) requestAnimationFrame(() => listEnd.current?.scrollIntoView({ block: "nearest" }));
      onChanged();
    } catch (err) {
      toast.error(errorOf(err, "Could not post your comment."));
    } finally {
      setSending(false);
    }
  };

  const removeComment = async (comment: PostComment) => {
    const hasReplies = comments?.some((c) => c.parentId === comment.id);
    if (!window.confirm(hasReplies ? "Delete this comment and its replies?" : "Delete this comment?")) return;
    try {
      await announcementsApi.removeComment(comment.announcementId, comment.id);
      setComments((current) => (current || []).filter((c) => c.id !== comment.id && c.parentId !== comment.id));
      if (replyTo && (replyTo.id === comment.id || replyTo.parentId === comment.id)) setReplyTo(null);
      onChanged();
    } catch (err) {
      toast.error(errorOf(err, "Could not delete the comment."));
    }
  };

  const likeComment = async (comment: PostComment) => {
    if (liking.current.has(comment.id)) return;
    liking.current.add(comment.id);
    const next = !comment.likedByMe;
    const apply = (likedByMe: boolean, likeCount: number) =>
      setComments((current) => (current || []).map((c) => (c.id === comment.id ? { ...c, likedByMe, likeCount } : c)));
    apply(next, comment.likeCount + (next ? 1 : -1));
    try {
      const res = await announcementsApi.setCommentLike(comment.announcementId, comment.id, next);
      apply(res.data.liked, res.data.likeCount);
    } catch (err) {
      apply(comment.likedByMe, comment.likeCount);
      toast.error(errorOf(err, "Could not save your like."));
    } finally {
      liking.current.delete(comment.id);
    }
  };

  const startReply = (comment: PostComment) => {
    setReplyTo(comment);
    requestAnimationFrame(() => input.current?.focus());
  };

  const showLikes = async () => {
    try {
      const lists = await Promise.all(ids.split(",").map((id) => announcementsApi.likes(id)));
      const people = lists.flatMap((r) => r.data as PostPerson[]);
      setLikesList([...new Map(people.map((p) => [p.userId, p])).values()]);
    } catch (err) {
      toast.error(errorOf(err, "Could not load likes."));
    }
  };

  const total = Math.max(data.commentCount, comments?.length || 0);
  // A reply whose parent is older than the loaded page is shown on its own.
  const loadedIds = new Set((comments || []).map((c) => c.id));
  const threads = (comments || []).filter((c) => !c.parentId || !loadedIds.has(c.parentId));

  const renderComment = (comment: PostComment, isReply = false) => (
    <div className="group flex items-start gap-2.5">
      <Avatar person={comment.author} className={isReply ? "h-6 w-6 text-[9px]" : undefined} />
      <div className="min-w-0 flex-1">
        <p className="break-words text-sm leading-5 text-slate-700"><b className="mr-1.5 font-semibold text-slate-950">{comment.author.name}</b>{comment.body}</p>
        <div className="mt-0.5 flex items-center gap-3 text-[11px] text-slate-400">
          <span>{ago(comment.createdAt)}</span>
          {comment.likeCount > 0 && <span className="tabular-nums">{comment.likeCount} {comment.likeCount === 1 ? "like" : "likes"}</span>}
          <button type="button" onClick={() => startReply(comment)} className="py-1 font-semibold text-slate-500 hover:text-slate-800">Reply</button>
        </div>
      </div>
      {comment.canDelete && (
        <button type="button" onClick={() => void removeComment(comment)} aria-label="Delete comment" className="rounded-lg p-1 text-slate-300 transition hover:text-rose-600 focus-visible:opacity-100 sm:opacity-0 sm:group-hover:opacity-100">
          <Trash2 className="h-3.5 w-3.5" />
        </button>
      )}
      <button type="button" onClick={() => void likeComment(comment)} aria-pressed={comment.likedByMe} aria-label={comment.likedByMe ? "Unlike comment" : "Like comment"} className="rounded-lg p-1 text-slate-400 transition hover:text-rose-600 active:scale-90">
        <Heart className={`h-3.5 w-3.5 ${comment.likedByMe ? "fill-rose-500 text-rose-500" : ""}`} />
      </button>
    </div>
  );

  return (
    <>
      <div className="relative touch-manipulation select-none" onClick={tap}>
        {children}
        {burst > 0 && (
          <span key={burst} aria-hidden="true" className="wp-heart-burst pointer-events-none absolute inset-0 z-20 grid place-items-center">
            <Heart className="h-24 w-24 fill-white text-white drop-shadow-[0_8px_24px_rgba(0,0,0,0.45)]" />
          </span>
        )}
      </div>

      <div className="border-t border-slate-200/70 bg-white px-4 py-3 sm:px-5">
        <div className="flex items-center gap-1">
          <button type="button" onClick={() => void setLike(!liked)} aria-pressed={liked} aria-label={liked ? "Unlike" : "Like"} className={`-ml-2 inline-flex h-9 items-center gap-1.5 rounded-full px-2.5 text-sm font-semibold transition hover:bg-rose-50 active:scale-90 ${liked ? "text-rose-600" : "text-slate-700"}`}>
            <Heart key={String(liked)} className={`h-6 w-6 ${liked ? "wp-heart-pop fill-rose-500 text-rose-500" : ""}`} />
            {likeCount > 0 && <span className="tabular-nums">{likeCount}</span>}
          </button>
          <button type="button" onClick={() => { setOpen(true); requestAnimationFrame(() => input.current?.focus()); }} aria-label="Comment" className="inline-flex h-9 items-center gap-1.5 rounded-full px-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-100">
            <MessageCircle className="h-6 w-6" />
            {total > 0 && <span className="tabular-nums">{total}</span>}
          </button>
          {celebration && (
            <button type="button" onClick={() => { setOpen(true); setDraft("Congratulations! 🎉"); requestAnimationFrame(() => input.current?.focus()); }} className="ml-auto inline-flex h-9 items-center rounded-full bg-gradient-to-r from-amber-400 to-rose-500 px-4 text-xs font-bold text-white shadow-sm transition hover:brightness-110 active:scale-95">
              🎉 Send wishes
            </button>
          )}
        </div>

        {likeCount > 0 && (
          <button type="button" onClick={() => void showLikes()} className="mt-1.5 flex items-center gap-2 text-left text-sm text-slate-600">
            <span className="flex -space-x-2">
              {data.likers.slice(0, 3).map((person, index) => <Avatar key={`${person.userId}-${index}`} person={person} className="h-6 w-6 text-[9px]" />)}
            </span>
            <span>
              Liked by <b className="font-semibold text-slate-900">{firstName || "a colleague"}</b>
              {others > 0 && <> and <b className="font-semibold text-slate-900">{others} {others === 1 ? "other" : "others"}</b></>}
            </span>
          </button>
        )}

        {total > 0 && (
          <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} className="mt-1.5 block text-sm text-slate-500 hover:text-slate-700">
            {open ? "Hide comments" : total === 1 ? "View 1 comment" : `View all ${total} comments`}
          </button>
        )}

        {open && (
          <>
            {comments === null ? (
              <Loader2 className="mt-3 h-4 w-4 animate-spin text-slate-400" aria-label="Loading comments" />
            ) : (
              <ul className="mt-3 max-h-72 space-y-3 overflow-y-auto">
                {threads.map((comment) => (
                  <li key={comment.id}>
                    {renderComment(comment)}
                    {comments.some((reply) => reply.parentId === comment.id) && (
                      <ul className="mt-3 space-y-3 pl-10">
                        {comments.filter((reply) => reply.parentId === comment.id).map((reply) => (
                          <li key={reply.id}>{renderComment(reply, true)}</li>
                        ))}
                      </ul>
                    )}
                  </li>
                ))}
                <li ref={listEnd} aria-hidden="true" />
              </ul>
            )}
            <div className="mt-2 flex gap-1 overflow-x-auto">
              {QUICK_EMOJI.map((emoji) => (
                <button key={emoji} type="button" onClick={() => { setDraft((v) => (v + emoji).slice(0, 500)); input.current?.focus(); }} className="rounded-lg px-2 py-1 text-lg transition hover:scale-110 hover:bg-slate-100">
                  {emoji}
                </button>
              ))}
            </div>
            {replyTo && (
              <div className="mt-2 flex items-center justify-between rounded-lg bg-slate-100 px-3 py-1.5 text-xs text-slate-600">
                <span>Replying to <b className="font-semibold text-slate-900">{replyTo.author.name}</b></span>
                <button type="button" onClick={() => setReplyTo(null)} aria-label="Cancel reply" className="rounded p-0.5 text-slate-400 hover:text-slate-700"><X className="h-3.5 w-3.5" /></button>
              </div>
            )}
            <form onSubmit={send} className="mt-1 flex items-center gap-2 rounded-full bg-slate-50 py-1 pl-4 pr-1.5 ring-1 ring-slate-200 focus-within:ring-2 focus-within:ring-indigo-500">
              <input ref={input} value={draft} maxLength={500} onChange={(e) => setDraft(e.target.value)} placeholder={replyTo ? "Write a reply..." : "Add a comment..."} aria-label={replyTo ? "Write a reply" : "Add a comment"} className="h-8 min-w-0 flex-1 bg-transparent text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none" />
              <button disabled={!draft.trim() || sending} className="rounded-full px-3 py-1 text-sm font-bold text-indigo-600 transition hover:bg-indigo-50 disabled:opacity-40">
                {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : "Post"}
              </button>
            </form>
          </>
        )}
      </div>

      {likesList && (
        <Modal z={60} onClose={() => setLikesList(null)}>
          <div role="dialog" aria-modal="true" aria-label="Likes" onClick={(e) => e.stopPropagation()} className="max-h-[70vh] w-full max-w-sm overflow-y-auto rounded-3xl bg-white p-5 shadow-2xl">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-slate-950">Likes</h2>
              <button type="button" onClick={() => setLikesList(null)} aria-label="Close" className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"><X className="h-4 w-4" /></button>
            </div>
            <ul className="mt-3 space-y-3">
              {likesList.map((person) => (
                <li key={person.userId} className="flex items-center gap-3 text-sm font-semibold text-slate-900">
                  <Avatar person={person} className="h-9 w-9 text-xs" />
                  {person.name}
                  <Heart className="ml-auto h-4 w-4 fill-rose-500 text-rose-500" />
                </li>
              ))}
            </ul>
          </div>
        </Modal>
      )}
    </>
  );
}
