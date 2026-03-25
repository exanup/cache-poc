import { FormEvent, useCallback, useEffect, useRef, useState } from "react";

type Attachment = {
  id: number;
  name: string;
  kind: string;
  createdAt: string;
};

type Report = {
  totalAttachments: number;
  latestAttachmentId: number;
  latestAttachmentName: string;
  latestAttachmentKind: string;
};

type FetchMeta = {
  status: number;
  etag: string;
  cacheControl: string;
  fetchedAt: string;
};

const API_BASE = "http://localhost:8080";

async function fetchWithETag<T>(
  path: string,
  previousETag: string,
  previousData: T
): Promise<{ data: T; meta: FetchMeta }> {
  const headers: HeadersInit = {};
  if (previousETag) {
    headers["If-None-Match"] = previousETag;
  }

  const response = await fetch(`${API_BASE}${path}`, { headers });
  const fetchedAt = new Date().toLocaleTimeString();
  const meta: FetchMeta = {
    status: response.status,
    etag: response.headers.get("ETag") ?? "",
    cacheControl: response.headers.get("Cache-Control") ?? "",
    fetchedAt
  };

  if (response.status === 304) {
    return { data: previousData, meta };
  }

  if (!response.ok) {
    throw new Error(`Request failed (${response.status})`);
  }

  const data = (await response.json()) as T;
  return { data, meta };
}

export function App() {
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [reports, setReports] = useState<Report | null>(null);
  const [attachmentsMeta, setAttachmentsMeta] = useState<FetchMeta | null>(null);
  const [reportsMeta, setReportsMeta] = useState<FetchMeta | null>(null);
  const [newName, setNewName] = useState("");
  const [newKind, setNewKind] = useState("document");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const attachmentsRef = useRef<Attachment[]>([]);
  const reportsRef = useRef<Report | null>(null);
  const attachmentsETagRef = useRef("");
  const reportsETagRef = useRef("");

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [{ data: attachmentsData, meta: aMeta }, { data: reportData, meta: rMeta }] =
        await Promise.all([
          fetchWithETag<Attachment[]>(
            "/v1/attachments",
            attachmentsETagRef.current,
            attachmentsRef.current
          ),
          fetchWithETag<Report>(
            "/v1/reports",
            reportsETagRef.current,
            reportsRef.current ?? {
              totalAttachments: 0,
              latestAttachmentId: 0,
              latestAttachmentName: "",
              latestAttachmentKind: ""
            }
          )
        ]);

      setAttachments(attachmentsData);
      setReports(reportData);
      setAttachmentsMeta(aMeta);
      setReportsMeta(rMeta);
      attachmentsRef.current = attachmentsData;
      reportsRef.current = reportData;
      attachmentsETagRef.current = aMeta.etag;
      reportsETagRef.current = rMeta.etag;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unknown error");
    } finally {
      setLoading(false);
    }
  }, []);

  const createAttachment = async (e: FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) {
      setError("Name is required");
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const response = await fetch(`${API_BASE}/v1/attachments`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: newName.trim(), kind: newKind.trim() || "document" })
      });

      if (!response.ok) {
        throw new Error(`Create failed (${response.status})`);
      }

      setNewName("");
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unknown error");
      setLoading(false);
    }
  };

  useEffect(() => {
    void refresh();
  }, [refresh]);

  return (
    <main style={{ fontFamily: "sans-serif", margin: "2rem", maxWidth: 900 }}>
      <h1>Cache POC</h1>
      <p>Write an attachment, then refresh to see reports change with it.</p>

      <div style={{ display: "flex", gap: "0.5rem", marginBottom: "1rem" }}>
        <button onClick={refresh} disabled={loading}>
          {loading ? "Loading..." : "Manual refresh"}
        </button>
      </div>

      <form onSubmit={createAttachment} style={{ display: "flex", gap: "0.5rem", marginBottom: "1rem" }}>
        <input
          placeholder="Attachment name"
          value={newName}
          onChange={(e) => setNewName(e.target.value)}
        />
        <input placeholder="Kind" value={newKind} onChange={(e) => setNewKind(e.target.value)} />
        <button type="submit" disabled={loading}>
          Create attachment
        </button>
      </form>

      {error && <p style={{ color: "crimson" }}>{error}</p>}

      <section style={{ marginBottom: "1.5rem" }}>
        <h2>Attachments</h2>
        <Meta meta={attachmentsMeta} />
        <ul>
          {attachments.map((a) => (
            <li key={a.id}>
              #{a.id} - {a.name} ({a.kind})
            </li>
          ))}
        </ul>
      </section>

      <section>
        <h2>Reports (derived from attachments)</h2>
        <Meta meta={reportsMeta} />
        {reports ? (
          <ul>
            <li>Total attachments: {reports.totalAttachments}</li>
            <li>
              Latest: #{reports.latestAttachmentId} - {reports.latestAttachmentName} ({reports.latestAttachmentKind})
            </li>
          </ul>
        ) : (
          <p>No report loaded yet.</p>
        )}
      </section>
    </main>
  );
}

function Meta({ meta }: { meta: FetchMeta | null }) {
  if (!meta) {
    return <p style={{ color: "#555" }}>No response yet.</p>;
  }
  return (
    <p style={{ color: "#555", marginTop: 0 }}>
      status: {meta.status} | ETag: {meta.etag || "(none)"} | Cache-Control: {meta.cacheControl || "(none)"} |
      fetched: {meta.fetchedAt}
    </p>
  );
}
