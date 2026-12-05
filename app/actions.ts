"use server";

import { createHash, randomBytes } from "node:crypto";
import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { createClient } from "@/lib/supabase/server";

function messageFrom(error: unknown) {
  return error instanceof Error ? error.message : "Something went wrong. Please try again.";
}

function inviteReturnPath(value: FormDataEntryValue | null) {
  const path = String(value ?? "");
  return /^\/invite\/[A-Za-z0-9_-]{32,128}$/.test(path) ? path : null;
}

export async function signIn(formData: FormData) {
  const email = String(formData.get("email") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  const next = inviteReturnPath(formData.get("next"));
  const nextQuery = next ? `&next=${encodeURIComponent(next)}` : "";
  if (!email || !password) redirect("/login?error=Enter%20your%20email%20and%20password");
  try {
    const supabase = await createClient();
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) redirect(`/login?error=${encodeURIComponent(error.message)}${nextQuery}`);
  } catch (error) {
    if (error instanceof Error && error.message.startsWith("NEXT_REDIRECT")) throw error;
    redirect(`/login?error=${encodeURIComponent(messageFrom(error))}${nextQuery}`);
  }
  redirect(next ?? "/dashboard");
}

export async function signUp(formData: FormData) {
  const email = String(formData.get("email") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  const name = String(formData.get("name") ?? "").trim();
  const next = inviteReturnPath(formData.get("next"));
  if (!name || !email || password.length < 8) {
    redirect("/signup?error=Add%20your%20name%2C%20a%20valid%20email%2C%20and%20a%20password%20of%20at%20least%208%20characters");
  }
  try {
    const supabase = await createClient();
    const siteUrl = process.env.NEXT_PUBLIC_SITE_URL;
    if (!siteUrl) redirect("/signup?error=Account%20confirmation%20is%20not%20configured%20yet");
    const emailRedirect = new URL("/auth/callback", siteUrl);
    if (next) emailRedirect.searchParams.set("next", next);
    const { error } = await supabase.auth.signUp({
      email,
      password,
      options: { data: { display_name: name }, emailRedirectTo: emailRedirect.toString() },
    });
    if (error) redirect(`/signup?error=${encodeURIComponent(error.message)}`);
  } catch (error) {
    if (error instanceof Error && error.message.startsWith("NEXT_REDIRECT")) throw error;
    redirect(`/signup?error=${encodeURIComponent(messageFrom(error))}`);
  }
  redirect(`/login?message=Check%20your%20email%20to%20confirm%20your%20account${next ? `&next=${encodeURIComponent(next)}` : ""}`);
}

export async function signOut() {
  const supabase = await createClient();
  const { error } = await supabase.auth.signOut();
  if (error) throw new Error("Unable to sign out. Please try again.");
  redirect("/");
}

export async function toggleProjectLike(formData: FormData) {
  const projectId = String(formData.get("project_id") ?? "");
  if (!projectId) redirect("/feed");
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect(`/login?message=${encodeURIComponent("Sign in to like projects")}`);
  const { data: existing, error: lookupError } = await supabase
    .from("project_likes")
    .select("project_id")
    .eq("project_id", projectId)
    .eq("user_id", user.id)
    .maybeSingle();
  if (lookupError) redirect("/feed?error=Unable%20to%20update%20the%20like");
  if (existing) {
    const { error } = await supabase.from("project_likes").delete().eq("project_id", projectId).eq("user_id", user.id);
    if (error) redirect("/feed?error=Unable%20to%20update%20the%20like");
  } else {
    const { error } = await supabase.from("project_likes").insert({ project_id: projectId, user_id: user.id });
    if (error) redirect("/feed?error=Unable%20to%20update%20the%20like");
  }
  redirect("/feed");
}

export async function addProjectComment(formData: FormData) {
  const projectId = String(formData.get("project_id") ?? "");
  const body = String(formData.get("body") ?? "").trim();
  if (!projectId) redirect("/feed");
  if (body.length < 1 || body.length > 1000) redirect(`/feed?error=${encodeURIComponent("Comment must be 1-1000 characters")}`);
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect(`/login?message=${encodeURIComponent("Sign in to add a comment")}`);
  const { error } = await supabase.from("project_comments").insert({ project_id: projectId, user_id: user.id, body });
  if (error) redirect("/feed?error=Unable%20to%20post%20the%20comment");
  redirect("/feed");
}

export async function requestCreatorConnection(formData: FormData) {
  const creatorId = String(formData.get("creator_id") ?? "");
  const idPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if (!idPattern.test(creatorId)) redirect("/feed?error=Invalid%20creator");
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect(`/login?message=${encodeURIComponent("Sign in to connect with creators")}`);
  if (creatorId === user.id) redirect("/feed");

  const [userLow, userHigh] = [user.id, creatorId].sort();
  const { data: existing, error: lookupError } = await supabase
    .from("creator_connections")
    .select("requested_by,status")
    .eq("user_low", userLow)
    .eq("user_high", userHigh)
    .maybeSingle();
  if (lookupError) redirect("/feed?error=Unable%20to%20check%20this%20connection");
  if (existing?.status === "pending" || existing?.status === "accepted") redirect("/feed");

  if (existing?.status === "declined") {
    if (existing.requested_by !== user.id) redirect("/feed?error=This%20creator%20declined%20the%20request");
    const { error } = await supabase
      .from("creator_connections")
      .update({ status: "pending" })
      .eq("user_low", userLow)
      .eq("user_high", userHigh);
    if (error) redirect("/feed?error=Unable%20to%20send%20the%20request");
  } else {
    const { error } = await supabase.from("creator_connections").insert({
      user_low: userLow,
      user_high: userHigh,
      requested_by: user.id,
    });
    if (error) redirect("/feed?error=Unable%20to%20send%20the%20request");
  }
  redirect("/feed");
}

export async function respondToCreatorConnection(formData: FormData) {
  const connectionLow = String(formData.get("connection_low") ?? "");
  const connectionHigh = String(formData.get("connection_high") ?? "");
  const response = String(formData.get("response") ?? "");
  if (!["accepted", "declined"].includes(response)) redirect("/notifications?error=Invalid%20request");
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data, error } = await supabase
    .from("creator_connections")
    .update({ status: response })
    .eq("user_low", connectionLow)
    .eq("user_high", connectionHigh)
    .eq("status", "pending")
    .select("user_low")
    .maybeSingle();
  if (error) redirect("/notifications?error=Unable%20to%20update%20the%20request");
  if (!data) redirect("/notifications?error=This%20connection%20request%20is%20no%20longer%20available");
  const { error: notificationError } = await supabase.from("notifications")
    .update({ read_at: new Date().toISOString() })
    .eq("recipient_id", user.id)
    .eq("event_type", "connection_request")
    .eq("connection_low", connectionLow)
    .eq("connection_high", connectionHigh)
    .is("read_at", null);
  if (notificationError) redirect("/notifications?error=Connection%20updated%2C%20but%20notifications%20could%20not%20be%20marked%20read");
  redirect("/notifications");
}

export async function markNotificationsRead() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { error } = await supabase
    .from("notifications")
    .update({ read_at: new Date().toISOString() })
    .eq("recipient_id", user.id)
    .is("read_at", null);
  if (error) redirect("/notifications?error=Unable%20to%20update%20notifications");
  redirect("/notifications");
}

export async function sendDirectMessage(recipientId: string, rawBody: string) {
  const body = rawBody.trim();
  const idPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if (!idPattern.test(recipientId) || body.length < 1 || body.length > 3000) {
    return { error: "Enter a message of 1-3000 characters." };
  }
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: "Please sign in again to send a message." };
  if (recipientId === user.id) return { error: "You cannot message yourself." };
  const { data: message, error } = await supabase.from("direct_messages").insert({
    sender_id: user.id,
    recipient_id: recipientId,
    body,
  }).select("id,sender_id,recipient_id,body,created_at,read_at").single();
  if (error) return { error: "Unable to send message. Confirm you are connected to this creator." };
  return { message };
}

export async function resetPassword(formData: FormData) {
  const email = String(formData.get("email") ?? "").trim();
  if (!email) redirect("/forgot-password?error=Enter%20your%20email%20address");
  try {
    const headerStore = await headers();
    const forwardedHost = headerStore.get("x-forwarded-host");
    const host = forwardedHost || headerStore.get("host");
    const forwardedProto = headerStore.get("x-forwarded-proto");
    const proto = forwardedProto || (host?.includes("localhost") ? "http" : "https");
    const siteUrl = host ? `${proto}://${host}` : process.env.NEXT_PUBLIC_SITE_URL;
    if (!siteUrl) redirect("/forgot-password?error=Password%20reset%20is%20not%20configured");

    const supabase = await createClient();
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${siteUrl}/auth/callback?next=/settings`,
    });
    if (error) redirect("/forgot-password?error=Unable%20to%20send%20the%20password%20reset%20email");
  } catch (error) {
    if (error instanceof Error && error.message.startsWith("NEXT_REDIRECT")) throw error;
    redirect("/forgot-password?error=Password%20reset%20could%20not%20be%20started");
  }
  redirect("/forgot-password?message=Password%20reset%20email%20sent.%20Check%20your%20inbox%20and%20spam%20folder.");
}

export async function createProject(formData: FormData) {
  const title = String(formData.get("title") ?? "").trim();
  if (title.length < 2 || title.length > 80) redirect("/dashboard?error=Project%20title%20must%20be%202%E2%80%9380%20characters");
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const slugBase = title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "untitled";
  const slug = `${slugBase}-${crypto.randomUUID().slice(0, 8)}`;
  const { data: project, error } = await supabase.from("projects").insert({
    owner_id: user.id,
    title,
    slug,
    description: String(formData.get("description") ?? "").trim().slice(0, 500),
    genre: String(formData.get("genre") ?? "Fantasy"),
    status: "draft",
  }).select("id").single();
  if (error) redirect(`/dashboard?error=${encodeURIComponent(error.message)}`);

  const { data: chapter, error: chapterError } = await supabase.from("chapters").insert({
    project_id: project.id,
    chapter_number: 1,
    title: "Chapter 1",
    status: "draft",
  }).select("id").single();
  if (chapterError) redirect(`/dashboard?error=${encodeURIComponent(chapterError.message)}`);
  const { data: page, error: pageError } = await supabase.from("pages").insert({
    chapter_id: chapter.id,
    page_number: 1,
    dialogue: "",
  }).select("id").single();
  if (pageError) redirect(`/dashboard?error=${encodeURIComponent(pageError.message)}`);
  redirect(`/studio/${project.id}?page=${page.id}`);
}

export async function savePageText(pageId: string, script: string, dialogue: string) {
  if (script.length > 20000 || dialogue.length > 12000) return { error: "Text is too long to save." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("save_page_text", {
    target_page_id: pageId,
    target_script: script,
    target_dialogue: dialogue,
  });
  if (error) return { error: error.message === "Not authorized" ? error.message : "Unable to save changes. Please try again." };
  return { ok: true };
}

export async function saveArtworkPath(pageId: string, artworkPath: string) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: "Please sign in again before saving artwork." };
  const { data: page } = await supabase.from("pages").select("chapter:chapters!inner(project_id)").eq("id", pageId).maybeSingle();
  const chapter = Array.isArray(page?.chapter) ? page.chapter[0] : page?.chapter;
  const projectId = chapter?.project_id;
  if (!projectId || artworkPath !== `${user.id}/${projectId}/${pageId}.png`) return { error: "Invalid artwork path." };
  const { data, error } = await supabase.from("pages").update({ artwork_path: artworkPath }).eq("id", pageId).select("id").maybeSingle();
  if (error) return { error: "Unable to save artwork. Please try again." };
  if (!data) return { error: "Page not found or you do not have permission to edit it." };
  return { ok: true };
}

export async function publishChapter(chapterId: string, published: boolean) {
  const supabase = await createClient();
  const { data, error } = await supabase.from("chapters").update({
    status: published ? "published" : "draft",
    published_at: published ? new Date().toISOString() : null,
    scheduled_at: null,
  }).eq("id", chapterId).select("id, project_id").maybeSingle();
  if (error) {
    return {
      error: error.message.includes("Publishing limit reached")
        ? "Publishing limit reached. Please try again in a few minutes."
        : "Unable to update publishing status.",
    };
  }
  if (!data) return { error: "Chapter not found or you do not have permission to publish it." };
  return { ok: true, projectId: data.project_id as string };
}

export async function scheduleChapterReleases(projectId: string, chapterIds: string[], firstRelease: string) {
  const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const releaseDate = new Date(firstRelease);
  if (!uuidPattern.test(projectId) || chapterIds.length < 1 || chapterIds.length > 5
    || chapterIds.some((id) => !uuidPattern.test(id)) || !Number.isFinite(releaseDate.getTime())) {
    return { error: "Choose up to five chapters and a valid release time." };
  }
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: "Please sign in again to schedule releases." };
  const { data, error } = await supabase.rpc("schedule_chapter_releases", {
    target_project_id: projectId,
    target_chapter_ids: chapterIds,
    first_release: releaseDate.toISOString(),
  });
  if (error || typeof data !== "number") {
    const detail = error?.message ?? "";
    return { error: detail.includes("Choose") || detail.includes("Only draft")
      ? detail
      : "Unable to schedule these releases. Check that the chapters are drafts and try again." };
  }
  return { scheduledCount: data };
}

export async function cancelScheduledChapter(chapterId: string) {
  const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if (!uuidPattern.test(chapterId)) return { error: "Invalid chapter." };
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: "Please sign in again to update this schedule." };
  const { data, error } = await supabase.from("chapters")
    .update({ scheduled_at: null })
    .eq("id", chapterId)
    .eq("status", "draft")
    .not("scheduled_at", "is", null)
    .select("id")
    .maybeSingle();
  if (error) return { error: "Unable to cancel this scheduled release." };
  if (!data) return { error: "The scheduled release was not found or has already been published." };
  return { ok: true };
}

export async function createProjectInvite(projectId: string, role: string): Promise<
  { error: string } | { inviteUrl: string; expiresAt: string }
> {
  const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if (!uuidPattern.test(projectId) || !["script_only", "canvas_edit"].includes(role)) {
    return { error: "Choose a valid project and collaborator role." };
  }
  const requestOrigin = (await headers()).get("origin");
  const configuredSiteUrl = process.env.NEXT_PUBLIC_SITE_URL;
  const inviteBaseUrl = requestOrigin || configuredSiteUrl;
  if (!inviteBaseUrl) return { error: "Invite links are unavailable until the app domain is configured." };
  let siteUrl: URL;
  try {
    siteUrl = new URL(inviteBaseUrl);
  } catch {
    return { error: "Invite links are unavailable because the app domain is invalid." };
  }
  if (siteUrl.protocol !== "http:" && siteUrl.protocol !== "https:") {
    return { error: "Invite links require an HTTP or HTTPS site URL." };
  }
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: "Please sign in again to invite a collaborator." };
  const { data: project, error: projectError } = await supabase.from("projects")
    .select("id")
    .eq("id", projectId)
    .eq("owner_id", user.id)
    .maybeSingle();
  if (projectError || !project) return { error: "Only the project owner can create invite links." };

  const token = randomBytes(32).toString("base64url");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
  const { error } = await supabase.from("project_invites").insert({
    project_id: projectId,
    token_hash: tokenHash,
    role,
    created_by: user.id,
    expires_at: expiresAt,
  });
  if (error) return { error: "Unable to create an invite link. Please try again." };
  return { inviteUrl: new URL(`/invite/${token}`, siteUrl.origin).toString(), expiresAt };
}

export async function createCollabRoomInvite(projectId: string, role: string): Promise<
  { error: string } | { inviteUrl: string; expiresAt: string }
> {
  const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if (!uuidPattern.test(projectId) || !["artist", "viewer"].includes(role)) {
    return { error: "Choose a valid project and collaboration role." };
  }
  const origin = (await headers()).get("origin") || process.env.NEXT_PUBLIC_SITE_URL;
  if (!origin) return { error: "Invite links are unavailable until the app domain is configured." };
  let siteUrl: URL;
  try {
    siteUrl = new URL(origin);
  } catch {
    return { error: "Invite links are unavailable because the app domain is invalid." };
  }
  if (siteUrl.protocol !== "http:" && siteUrl.protocol !== "https:") {
    return { error: "Invite links require an HTTP or HTTPS site URL." };
  }
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: "Please sign in again to invite a collaborator." };
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
  const { data, error } = await supabase.from("collab_rooms").insert({
    project_id: projectId,
    invite_role: role,
    created_by: user.id,
    expires_at: expiresAt,
  }).select("share_code").maybeSingle();
  if (error || !data?.share_code) return { error: "Unable to create a collaboration invite. Please try again." };
  return { inviteUrl: new URL(`/invite/${data.share_code}`, siteUrl.origin).toString(), expiresAt };
}

export async function acceptProjectInvite(token: string) {
  if (token.length < 32 || token.length > 128 || !/^[A-Za-z0-9_-]+$/.test(token)) {
    return { error: "This invite link is invalid or expired." };
  }
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: "Sign in to accept this invite." };
  const { data, error } = await supabase.rpc("accept_project_invite", { invite_token: token });
  if (!error && typeof data === "string") return { projectId: data };
  const { data: roomProjectId, error: roomError } = await supabase.rpc("accept_collab_room_invite", { invite_code: token });
  if (roomError || typeof roomProjectId !== "string") {
    return { error: error?.message.includes("cannot be accepted")
      ? "This invite cannot be accepted by your account."
      : "This invite link is invalid, expired, or already used." };
  }
  return { projectId: roomProjectId };
}

export async function removeProjectCollaborator(projectId: string, userId: string) {
  const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if (!uuidPattern.test(projectId) || !uuidPattern.test(userId)) return { error: "Invalid project collaborator." };
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: "Please sign in again to manage collaborators." };
  const { data, error } = await supabase.from("project_collaborators")
    .delete()
    .eq("project_id", projectId)
    .eq("user_id", userId)
    .select("user_id")
    .maybeSingle();
  if (error) return { error: "Unable to remove this collaborator." };
  if (!data) return { error: "Collaborator not found or you do not have permission." };
  return { ok: true };
}

export async function createChapterProcessAsset(projectId: string, chapterId: string, imagePath: string, caption: string) {
  const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if (!uuidPattern.test(projectId) || !uuidPattern.test(chapterId) || caption.length > 180) {
    return { error: "Choose a valid chapter and a caption under 180 characters." };
  }
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: "Please sign in again to add process artwork." };
  const expectedPrefix = `${user.id}/${projectId}/process/`;
  const fileToken = imagePath.startsWith(expectedPrefix) ? imagePath.slice(expectedPrefix.length) : "";
  if (!uuidPattern.test(fileToken)) return { error: "Invalid process artwork path." };
  const { data: project, error: projectError } = await supabase.from("projects")
    .select("id")
    .eq("id", projectId)
    .eq("owner_id", user.id)
    .maybeSingle();
  if (projectError || !project) return { error: "Only the project owner can add process artwork." };
  const { data: chapter, error: chapterError } = await supabase.from("chapters")
    .select("id")
    .eq("id", chapterId)
    .eq("project_id", projectId)
    .maybeSingle();
  if (chapterError || !chapter) return { error: "Chapter not found in this project." };
  const { error } = await supabase.from("chapter_process_assets").insert({
    project_id: projectId,
    chapter_id: chapterId,
    owner_id: user.id,
    image_path: imagePath,
    caption: caption.trim(),
  });
  if (error) return { error: "Unable to attach this process image to the chapter." };
  return { ok: true };
}

export async function deleteChapterProcessAsset(assetId: string) {
  const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if (!uuidPattern.test(assetId)) return { error: "Invalid process image." };
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: "Please sign in again to remove process artwork." };
  const { data, error } = await supabase.from("chapter_process_assets")
    .delete()
    .eq("id", assetId)
    .eq("owner_id", user.id)
    .select("image_path")
    .maybeSingle();
  if (error) return { error: "Unable to remove this process image." };
  if (!data) return { error: "Process image not found or you do not have permission." };
  return { imagePath: data.image_path };
}

export async function addChapter(projectId: string, chapterId: string, pageId: string) {
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  if (!uuid.test(projectId) || !uuid.test(chapterId) || !uuid.test(pageId)) return { error: "Invalid project or creation identifiers." };
  const supabase = await createClient();
  const { data: existing, error: listError } = await supabase.from("chapters").select("chapter_number").eq("project_id", projectId).order("chapter_number", { ascending: false }).limit(1);
  if (listError) return { error: "Unable to load chapters." };
  const chapterNumber = (existing?.[0]?.chapter_number ?? 0) + 1;
  const { data: chapter, error } = await supabase.from("chapters").insert({
    id: chapterId,
    project_id: projectId,
    chapter_number: chapterNumber,
    title: `Chapter ${chapterNumber}`,
    status: "draft",
  }).select("id").single();
  if (error) return { error: "Unable to create chapter." };
  const { data: page, error: pageError } = await supabase.from("pages").insert({
    id: pageId,
    chapter_id: chapter.id,
    page_number: 1,
    dialogue: "",
  }).select("id").single();
  if (pageError) {
    const { error: rollbackError } = await supabase.from("chapters").delete().eq("id", chapter.id);
    if (rollbackError) return { error: "The chapter exists, but its first page could not be created. Refresh the project to reconcile it." };
    return { error: "Unable to create the chapter's first page. Please try again." };
  }
  return { ok: true, pageId: page.id as string };
}

export async function addPage(chapterId: string, projectId: string, pageId: string) {
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  if (!uuid.test(chapterId) || !uuid.test(projectId) || !uuid.test(pageId)) return { error: "Invalid project or creation identifiers." };
  const supabase = await createClient();
  const { data: chapter, error: chapterError } = await supabase.from("chapters").select("id").eq("id", chapterId).eq("project_id", projectId).maybeSingle();
  if (chapterError || !chapter) return { error: "Chapter not found or you do not have permission to edit it." };
  const { data: existing, error: listError } = await supabase.from("pages").select("page_number").eq("chapter_id", chapterId).order("page_number", { ascending: false }).limit(1);
  if (listError) return { error: "Unable to load pages." };
  const pageNumber = (existing?.[0]?.page_number ?? 0) + 1;
  const { data: page, error } = await supabase.from("pages").insert({
    id: pageId,
    chapter_id: chapterId,
    page_number: pageNumber,
    dialogue: "",
  }).select("id").single();
  if (error) return { error: "Unable to create page." };
  return { ok: true, pageId: page.id as string };
}

export async function updateAccount(formData: FormData) {
  const displayName = String(formData.get("display_name") ?? "").trim();
  if (displayName.length < 2 || displayName.length > 60) redirect("/settings?error=Name%20must%20be%202%E2%80%9360%20characters");
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { error } = await supabase.from("profiles").update({ display_name: displayName }).eq("id", user.id);
  if (error) redirect(`/settings?error=${encodeURIComponent(error.message)}`);
  redirect("/settings?message=Profile%20updated");
}

export async function updatePassword(formData: FormData) {
  const password = String(formData.get("password") ?? "");
  if (password.length < 8) redirect("/settings?error=Password%20must%20be%20at%20least%208%20characters");
  const supabase = await createClient();
  const { error } = await supabase.auth.updateUser({ password });
  if (error) redirect(`/settings?error=${encodeURIComponent(error.message)}`);
  redirect("/settings?message=Password%20updated");
}

export async function adminSetSuspended(userId: string, suspended: boolean) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user || user.app_metadata.role !== "admin") return { error: "Not authorized." };
  if (user.id === userId && suspended) return { error: "You cannot suspend your own admin account." };
  const { error } = await supabase.from("profiles").update({ is_suspended: suspended }).eq("id", userId);
  if (error) return { error: "Unable to update account status." };
  return { ok: true };
}

export async function updateCreatorProfile(formData: FormData) {
  const displayName = String(formData.get("display_name") ?? "").trim();
  const bio = String(formData.get("bio") ?? "").trim();
  const avatarValue = String(formData.get("avatar_url") ?? "").trim();
  if (displayName.length < 2 || displayName.length > 60 || bio.length > 500) {
    redirect("/settings?error=Check%20your%20name%20and%20bio%20length");
  }
  let avatarUrl: string | null = null;
  if (avatarValue) {
    try {
      const parsed = new URL(avatarValue);
      if (parsed.protocol !== "https:") throw new Error("Invalid URL");
      avatarUrl = parsed.toString();
    } catch {
      redirect("/settings?error=Avatar%20URL%20must%20use%20HTTPS");
    }
  }
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { error } = await supabase.rpc("update_creator_profile", {
    new_display_name: displayName,
    new_bio: bio,
    new_avatar_url: avatarUrl,
  });
  if (error) redirect("/settings?error=Unable%20to%20update%20your%20public%20profile");
  redirect("/settings?message=Public%20profile%20updated");
}

export async function setProjectBookmark(projectId: string, saved: boolean) {
  const idPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if (!idPattern.test(projectId)) return { error: "Invalid project." };
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: "Sign in to save this series." };
  if (saved) {
    const { error } = await supabase.from("project_bookmarks").upsert(
      { user_id: user.id, project_id: projectId },
      { onConflict: "user_id,project_id", ignoreDuplicates: true },
    );
    if (error) return { error: "Unable to save this series." };
  } else {
    const { error } = await supabase.from("project_bookmarks")
      .delete().eq("user_id", user.id).eq("project_id", projectId);
    if (error) return { error: "Unable to remove this saved series." };
  }
  return { ok: true, saved };
}

export async function saveReadingProgress(projectId: string, chapterId: string, pageNumber: number) {
  const idPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if (!idPattern.test(projectId) || !idPattern.test(chapterId) || !Number.isInteger(pageNumber) || pageNumber < 1) {
    return { error: "Invalid reading position." };
  }
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: "Sign in to save your reading progress." };
  const { data: chapter } = await supabase.from("chapters")
    .select("id")
    .eq("id", chapterId)
    .eq("project_id", projectId)
    .eq("status", "published")
    .maybeSingle();
  if (!chapter) return { error: "This chapter is not available to save." };
  const { data: page } = await supabase.from("pages")
    .select("id")
    .eq("chapter_id", chapterId)
    .eq("page_number", pageNumber)
    .maybeSingle();
  if (!page) return { error: "This page is not available to save." };
  const { error } = await supabase.from("reading_progress").upsert({
    user_id: user.id,
    project_id: projectId,
    chapter_id: chapterId,
    page_number: pageNumber,
    updated_at: new Date().toISOString(),
  }, { onConflict: "user_id,project_id" });
  if (error) return { error: "Unable to save your reading progress." };
  return { ok: true };
}

export async function blockCreator(creatorId: string, blocked: boolean) {
  const idPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if (!idPattern.test(creatorId)) return { error: "Invalid creator." };
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: "Sign in to manage blocked creators." };
  if (user.id === creatorId) return { error: "You cannot block yourself." };
  if (blocked) {
    const { error } = await supabase.from("user_blocks").upsert(
      { blocker_id: user.id, blocked_id: creatorId },
      { onConflict: "blocker_id,blocked_id", ignoreDuplicates: true },
    );
    if (error) return { error: "Unable to block this creator." };
  } else {
    const { error } = await supabase.from("user_blocks")
      .delete().eq("blocker_id", user.id).eq("blocked_id", creatorId);
    if (error) return { error: "Unable to unblock this creator." };
  }
  return { ok: true, blocked };
}

export async function submitContentReport(
  targetType: "creator" | "project",
  targetId: string,
  reason: string,
  details: string,
) {
  const idPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const validReasons = ["spam", "harassment", "copyright", "inappropriate", "other"];
  if (!idPattern.test(targetId) || !["creator", "project"].includes(targetType) || !validReasons.includes(reason)) {
    return { error: "Check the report details and try again." };
  }
  if (details.length > 1000) return { error: "Report details must be 1,000 characters or fewer." };
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: "Sign in to submit a report." };
  if (targetType === "creator" && user.id === targetId) return { error: "You cannot report your own profile." };
  const { error } = await supabase.from("content_reports").insert({
    reporter_id: user.id,
    reported_user_id: targetType === "creator" ? targetId : null,
    project_id: targetType === "project" ? targetId : null,
    reason,
    details: details.trim(),
  });
  if (error) return { error: "Unable to submit your report. Please try again." };
  return { ok: true };
}

export async function reviewContentReport(reportId: string) {
  const idPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user || user.app_metadata.role !== "admin") return { error: "Not authorized." };
  if (!idPattern.test(reportId)) return { error: "Invalid report." };
  const { data, error } = await supabase.from("content_reports")
    .update({ status: "resolved", reviewed_at: new Date().toISOString() })
    .eq("id", reportId).eq("status", "open").select("id").maybeSingle();
  if (error) return { error: "Unable to update this report." };
  if (!data) return { error: "This report has already been resolved." };
  return { ok: true };
}

export async function createSupportRequest(formData: FormData) {
  const category = String(formData.get("category") ?? "");
  const subject = String(formData.get("subject") ?? "").trim();
  const message = String(formData.get("message") ?? "").trim();
  const validCategories = ["Account access", "Creator tools", "Publishing", "Reader experience", "Safety or reporting", "Other"];
  if (!validCategories.includes(category) || subject.length < 3 || subject.length > 120 || message.length < 10 || message.length > 5000) {
    redirect(`/support?error=${encodeURIComponent("Check the category, subject, and message length. / Suriin ang kategorya, paksa, at haba ng mensahe.")}`);
  }
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect(`/login?message=${encodeURIComponent("Sign in to send a support request. / Mag-sign in para makapagpadala ng support request.")}`);
  const { error } = await supabase.from("support_requests").insert({
    user_id: user.id,
    category,
    subject,
    message,
  });
  if (error) redirect(`/support?error=${encodeURIComponent("Unable to send your request. Please try again. / Hindi naipadala ang request. Subukan muli.")}`);
  redirect("/support?sent=1");
}

export async function replyToSupportRequest(formData: FormData) {
  const requestId = String(formData.get("request_id") ?? "");
  const reply = String(formData.get("reply") ?? "").trim();
  const idPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if (!idPattern.test(requestId) || reply.length < 2 || reply.length > 5000) {
    redirect("/admin?supportError=Check%20the%20request%20and%20reply");
  }
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user || user.app_metadata.role !== "admin") redirect("/dashboard");
  const { data, error } = await supabase.from("support_requests")
    .update({ reply, status: "answered", answered_at: new Date().toISOString() })
    .eq("id", requestId)
    .eq("status", "open")
    .select("id")
    .maybeSingle();
  if (error) redirect("/admin?supportError=Unable%20to%20send%20the%20reply");
  if (!data) redirect("/admin?supportError=This%20request%20has%20already%20been%20answered");
  redirect("/admin?support=answered");
}
