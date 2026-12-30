
import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function getDefaultKey(variableName: string, fallbackName?: string) {
  const raw = Deno.env.get(variableName);

  if (raw) {
    try {
      const parsed = JSON.parse(raw);
      return parsed.default ?? Object.values(parsed)[0] ?? null;
    } catch {
      return raw;
    }
  }

  return fallbackName ? Deno.env.get(fallbackName) : null;
}

function jsonResponse(
  body: Record<string, unknown>,
  status = 200
) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...corsHeaders,
      "Content-Type": "application/json",
    },
  });
}

function logError(stage: string, error: unknown) {
  console.error(`[create-student-account] ${stage}`, error);
}

const supabaseUrl = Deno.env.get("SUPABASE_URL");

const publishableKey = getDefaultKey(
  "SUPABASE_PUBLISHABLE_KEYS",
  "SUPABASE_ANON_KEY"
);

const secretKey = getDefaultKey(
  "SUPABASE_SECRET_KEYS",
  "SUPABASE_SERVICE_ROLE_KEY"
);

if (!supabaseUrl || !publishableKey || !secretKey) {
  throw new Error("Supabase environment configuration is missing.");
}

const supabaseAdmin = createClient(supabaseUrl, secretKey, {
  auth: {
    autoRefreshToken: false,
    persistSession: false,
    detectSessionInUrl: false,
  },
});

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  if (req.method !== "POST") {
    return jsonResponse({ error: "Method not allowed." }, 405);
  }

  let invitedUserId: string | null = null;

  try {
    console.log("[create-student-account] Request started");

    const authorization = req.headers.get("Authorization");

    if (!authorization?.startsWith("Bearer ")) {
      return jsonResponse({ error: "Unauthorized." }, 401);
    }

    const token = authorization.replace("Bearer ", "");

    const supabaseUser = createClient(
      supabaseUrl,
      publishableKey,
      {
        global: {
          headers: { Authorization: authorization },
        },
        auth: {
          autoRefreshToken: false,
          persistSession: false,
          detectSessionInUrl: false,
        },
      }
    );

    const {
      data: { user },
      error: userError,
    } = await supabaseUser.auth.getUser(token);

    if (userError || !user) {
      logError("Authentication failed", userError);
      return jsonResponse({ error: "Invalid user session." }, 401);
    }

    console.log("[create-student-account] Authentication successful");

    const body = await req.json();
    const studentId = body.studentId;

    if (
      typeof studentId !== "string" ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(studentId)
    ) {
      return jsonResponse({ error: "Invalid student ID." }, 400);
    }

    // Check Warden profile
    console.log("[create-student-account] Checking Warden profile");

    const { data: profile, error: profileError } =
      await supabaseAdmin
        .from("profiles")
        .select("id, role")
        .eq("id", user.id)
        .maybeSingle();

    if (profileError) {
      logError("Warden profile query failed", {
        code: profileError.code,
        message: profileError.message,
        details: profileError.details,
        hint: profileError.hint,
      });

      return jsonResponse(
        {
          error: "Warden profile query failed.",
          details: profileError.message,
          code: profileError.code,
        },
        500
      );
    }

    if (!profile) {
      console.error("[create-student-account] Warden profile not found");

      return jsonResponse(
        { error: "Warden profile not found." },
        403
      );
    }

    if (profile.role !== "warden") {
      console.error("[create-student-account] Invalid Warden role");

      return jsonResponse(
        {
          error: "User role is not warden.",
          actualRole: profile.role,
        },
        403
      );
    }

    console.log("[create-student-account] Warden verified");

    // Find assigned hostel
    console.log("[create-student-account] Checking assigned hostel");

    const { data: hostel, error: hostelError } =
      await supabaseAdmin
        .from("hostels")
        .select("id, name")
        .eq("warden_user_id", user.id)
        .maybeSingle();

    if (hostelError) {
      logError("Hostel query failed", {
        code: hostelError.code,
        message: hostelError.message,
        details: hostelError.details,
        hint: hostelError.hint,
      });

      return jsonResponse(
        {
          error: "Hostel query failed.",
          details: hostelError.message,
          code: hostelError.code,
        },
        500
      );
    }

    if (!hostel) {
      return jsonResponse(
        { error: "No hostel is assigned to this Warden." },
        403
      );
    }

    console.log("[create-student-account] Hostel verified");

    // Find student in assigned hostel
    console.log("[create-student-account] Checking student record");

    const { data: student, error: studentError } =
      await supabaseAdmin
        .from("students")
        .select("id, full_name, email, hostel_id, auth_user_id")
        .eq("id", studentId)
        .eq("hostel_id", hostel.id)
        .maybeSingle();

    if (studentError || !student) {
      logError("Student query failed", studentError);

      return jsonResponse(
        {
          error: "Student not found in your assigned hostel.",
          details: studentError?.message,
          code: studentError?.code,
        },
        404
      );
    }

    if (student.auth_user_id) {
      return jsonResponse(
        { error: "This student already has a login account." },
        409
      );
    }

    const email = student.email?.trim().toLowerCase();

    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return jsonResponse(
        { error: "Please add a valid student email first." },
        400
      );
    }

    console.log("[create-student-account] Student verified");

    // Send invitation
    console.log("[create-student-account] Sending invitation");

    const { data: invitation, error: invitationError } =
      await supabaseAdmin.auth.admin.inviteUserByEmail(email, {
        data: {
          full_name: student.full_name,
          role: "student",
        },
      });

    if (invitationError || !invitation.user) {
      logError("Invitation failed", invitationError);

      return jsonResponse(
        {
          error:
            invitationError?.message ||
            "Could not send the student invitation.",
        },
        400
      );
    }

    invitedUserId = invitation.user.id;

    console.log("[create-student-account] Invitation API succeeded");

    // Create student profile
    console.log("[create-student-account] Creating student profile");

    const { error: saveProfileError } =
      await supabaseAdmin
        .from("profiles")
        .upsert(
          {
            id: invitedUserId,
            full_name: student.full_name,
            email,
            role: "student",
          },
          { onConflict: "id" }
        );

    if (saveProfileError) {
      logError("Student profile creation failed", {
        code: saveProfileError.code,
        message: saveProfileError.message,
        details: saveProfileError.details,
        hint: saveProfileError.hint,
      });

      await supabaseAdmin.auth.admin.deleteUser(invitedUserId);
      invitedUserId = null;

      return jsonResponse(
        {
          error: "Could not create the student profile.",
          details: saveProfileError.message,
          code: saveProfileError.code,
        },
        500
      );
    }

    console.log("[create-student-account] Student profile created");

    // Link Auth account to student record
    console.log("[create-student-account] Linking student account");

    const { data: linkedStudent, error: linkError } =
      await supabaseAdmin
        .from("students")
        .update({ auth_user_id: invitedUserId })
        .eq("id", student.id)
        .eq("hostel_id", hostel.id)
        .is("auth_user_id", null)
        .select("id")
        .maybeSingle();

    if (linkError || !linkedStudent) {
      logError("Student account linking failed", linkError);

      await supabaseAdmin
        .from("profiles")
        .delete()
        .eq("id", invitedUserId);

      await supabaseAdmin.auth.admin.deleteUser(invitedUserId);
      invitedUserId = null;

      return jsonResponse(
        {
          error: "Could not link the login account to the student record.",
          details: linkError?.message ?? "No student row was updated.",
          code: linkError?.code,
        },
        500
      );
    }

    console.log("[create-student-account] Student account linked successfully");

    return jsonResponse({
      success: true,
      message: "Student invitation sent successfully.",
      studentName: student.full_name,
      email,
    });

  } catch (error) {
    logError("Unexpected error", error);

    return jsonResponse(
      {
        error:
          error instanceof Error
            ? error.message
            : "An unexpected error occurred.",
      },
      500
    );
  }
});
