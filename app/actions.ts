"use server";

import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { createClient } from "@/lib/supabase/server";

function messageFrom(error: unknown) {
  return error instanceof Error ? error.message : "Something went wrong. Please try again.";
}

export async function signIn(formData: FormData) {
  const email = String(formData.get("email") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  if (!email || !password) redirect("/login?error=Enter%20your%20email%20and%20password");
  try {
    const supabase = await createClient();
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) redirect(`/login?error=${encodeURIComponent(error.message)}`);
  } catch (error) {
    if (error instanceof Error && error.message.startsWith("NEXT_REDIRECT")) throw error;
    redirect(`/login?error=${encodeURIComponent(messageFrom(error))}`);
  }
  redirect("/dashboard");
}

export async function signUp(formData: FormData) {
  const email = String(formData.get("email") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  const name = String(formData.get("name") ?? "").trim();
  if (!name || !email || password.length < 8) {
    redirect("/signup?error=Add%20your%20name%2C%20a%20valid%20email%2C%20and%20a%20password%20of%20at%20least%208%20characters");
  }
  try {
    const supabase = await createClient();
    const siteUrl = process.env.NEXT_PUBLIC_SITE_URL;
    if (!siteUrl) redirect("/signup?error=Account%20confirmation%20is%20not%20configured%20yet");
    const { error } = await supabase.auth.signUp({
      email,
      password,
      options: { data: { display_name: name }, emailRedirectTo: `${siteUrl}/auth/callback` },
    });
    if (error) redirect(`/signup?error=${encodeURIComponent(error.message)}`);
  } catch (error) {
    if (error instanceof Error && error.message.startsWith("NEXT_REDIRECT")) throw error;
    redirect(`/signup?error=${encodeURIComponent(messageFrom(error))}`);
  }
  redirect("/login?message=Check%20your%20email%20to%20confirm%20your%20account");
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

export async function sendDirectMessage(formData: FormData) {
  const recipientId = String(formData.get("recipient_id") ?? "");
  const body = String(formData.get("body") ?? "").trim();
  const idPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if (!idPattern.test(recipientId) || body.length < 1 || body.length > 3000) {
    redirect(`/messages/${encodeURIComponent(recipientId)}?error=${encodeURIComponent("Enter a message of 1-3000 characters")}`);
  }
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  if (recipientId === user.id) redirect("/messages");
  const { error } = await supabase.from("direct_messages").insert({
    sender_id: user.id,
    recipient_id: recipientId,
    body,
  });
  if (error) redirect(`/messages/${recipientId}?error=${encodeURIComponent("Unable to send message. Confirm you are connected to this creator.")}`);
  redirect(`/messages/${recipientId}`);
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

export async function addChapter(projectId: string) {
  const supabase = await createClient();
  const { data: existing, error: listError } = await supabase.from("chapters").select("chapter_number").eq("project_id", projectId).order("chapter_number", { ascending: false }).limit(1);
  if (listError) return { error: "Unable to load chapters." };
  const chapterNumber = (existing?.[0]?.chapter_number ?? 0) + 1;
  const { data: chapter, error } = await supabase.from("chapters").insert({
    project_id: projectId,
    chapter_number: chapterNumber,
    title: `Chapter ${chapterNumber}`,
    status: "draft",
  }).select("id").single();
  if (error) return { error: "Unable to create chapter." };
  const { data: page, error: pageError } = await supabase.from("pages").insert({
    chapter_id: chapter.id,
    page_number: 1,
    dialogue: "",
  }).select("id").single();
  if (pageError) return { error: "Chapter created, but its first page could not be created." };
  return { ok: true, pageId: page.id as string };
}

export async function addPage(chapterId: string, projectId: string) {
  const supabase = await createClient();
  const { data: chapter, error: chapterError } = await supabase.from("chapters").select("id").eq("id", chapterId).eq("project_id", projectId).maybeSingle();
  if (chapterError || !chapter) return { error: "Chapter not found or you do not have permission to edit it." };
  const { data: existing, error: listError } = await supabase.from("pages").select("page_number").eq("chapter_id", chapterId).order("page_number", { ascending: false }).limit(1);
  if (listError) return { error: "Unable to load pages." };
  const pageNumber = (existing?.[0]?.page_number ?? 0) + 1;
  const { data: page, error } = await supabase.from("pages").insert({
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
