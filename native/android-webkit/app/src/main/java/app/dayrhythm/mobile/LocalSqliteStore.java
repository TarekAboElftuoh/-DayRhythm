package app.dayrhythm.mobile;

import android.content.ContentValues;
import android.content.Context;
import android.database.Cursor;
import android.database.sqlite.SQLiteDatabase;
import android.database.sqlite.SQLiteOpenHelper;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.concurrent.ExecutionException;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.RejectedExecutionException;

/** Process-wide SQLite queue. Activity recreation cannot drop writes or let a new reader pass them. */
public final class LocalSqliteStore extends SQLiteOpenHelper {
    private static final String DB_NAME = "dayrhythm_v2.db";
    private static final int DB_VERSION = 1;
    /** Longest expected offline period; mirrors TOMBSTONE_TTL_MS in dayTaskPurge.ts. */
    private static final long TOMBSTONE_RETENTION_MS = 30L * 24 * 60 * 60 * 1000;
    /** Only dated tombstones age out. Live rows (the cached account state) never do. */
    private static final String PRUNE_TOMBSTONES_SQL =
            "DELETE FROM spirc_entities WHERE deleted = 1 AND timestamp_ms > 0 AND timestamp_ms < ?";
    private static volatile LocalSqliteStore instance;
    private final Context appContext;

    public static LocalSqliteStore getInstance(Context context) {
        if (instance == null) {
            synchronized (LocalSqliteStore.class) {
                if (instance == null) {
                    instance = new LocalSqliteStore(context.getApplicationContext());
                }
            }
        }
        return instance;
    }

    private LocalSqliteStore(Context context) {
        super(context, DB_NAME, null, DB_VERSION);
        appContext = context;
        setWriteAheadLoggingEnabled(true);
    }

    @Override
    public void onCreate(SQLiteDatabase db) {
        db.execSQL(
                "CREATE TABLE IF NOT EXISTS spirc_entities (" +
                        "entity_id TEXT PRIMARY KEY," +
                        "entity_kind INTEGER NOT NULL," +
                        "lamport_seq INTEGER NOT NULL," +
                        "client_id TEXT NOT NULL," +
                        "timestamp_ms INTEGER NOT NULL," +
                        "deleted INTEGER NOT NULL DEFAULT 0," +
                        "payload_json TEXT NOT NULL)"
        );
    }

    @Override
    public void onUpgrade(SQLiteDatabase db, int oldVersion, int newVersion) {
        onCreate(db);
    }

    private final ExecutorService queue = Executors.newSingleThreadExecutor();

    private boolean pruned; // queue thread only

    /** Once per process, on the first write, so launch and bridge reads never wait for it. */
    private void pruneTombstonesOnce() {
        if (pruned) return;
        pruned = true;
        try {
            getWritableDatabase().execSQL(PRUNE_TOMBSTONES_SQL,
                    new Object[]{System.currentTimeMillis() - TOMBSTONE_RETENTION_MS});
        } catch (RuntimeException failure) {
            android.util.Log.e("DayRhythmDb", "Tombstone prune failed", failure);
        }
    }

    boolean queueUpsert(String id, int kind, long seq, String client, long timestamp, boolean deleted, String json) {
        if (id == null || id.isEmpty()) return false;
        try {
            queue.execute(() -> {
                pruneTombstonesOnce();
                try {
                    upsertEntity(id, kind, seq, client, timestamp, deleted, json);
                } catch (RuntimeException failure) {
                    android.util.Log.e("DayRhythmDb", "Queued write failed", failure);
                }
            });
            return true;
        } catch (RejectedExecutionException rejected) {
            return false;
        }
    }

    /** Sign-out: deletes the whole file, WAL included. Writes queued earlier run first; the next use recreates it. */
    void queueWipe() {
        queue.execute(() -> {
            try {
                close();
                SQLiteDatabase.deleteDatabase(appContext.getDatabasePath(DB_NAME));
                if (appContext.getDatabasePath(DB_NAME).exists()) getWritableDatabase().execSQL("DELETE FROM spirc_entities");
            } catch (RuntimeException failure) {
                android.util.Log.e("DayRhythmDb", "Sign-out wipe failed", failure);
            }
        });
    }

    /** The synchronous WebView bridge waits on its own thread, never holding the store monitor. */
    String loadAllJson() {
        if (android.os.Looper.myLooper() == android.os.Looper.getMainLooper()) return "";
        try {
            return queue.submit(this::readAllJson).get();
        } catch (InterruptedException interrupted) {
            Thread.currentThread().interrupt();
        } catch (ExecutionException | RejectedExecutionException failure) {
            android.util.Log.e("DayRhythmDb", "Queued read failed", failure);
        }
        return "";
    }

    private boolean upsertEntity(
            String entityId,
            int entityKind,
            long lamportSeq,
            String clientId,
            long timestampMs,
            boolean deleted,
            String payloadJson
    ) {
        if (entityId == null || entityId.isEmpty()) return false;
        SQLiteDatabase db = getWritableDatabase();
        try (Cursor c = db.rawQuery(
                "SELECT lamport_seq, client_id FROM spirc_entities WHERE entity_id = ?",
                new String[]{entityId}
        )) {
            if (c.moveToFirst()) {
                long localSeq = c.getLong(0);
                String localClient = c.getString(1);
                boolean wins = NativeCore.isLoaded()
                        ? NativeCore.lamportWins(localSeq, localClient, lamportSeq, clientId)
                        : (lamportSeq > localSeq || (lamportSeq == localSeq && String.valueOf(clientId).compareTo(String.valueOf(localClient)) > 0));
                if (!wins) return false;
            }
        }

        ContentValues cv = new ContentValues();
        cv.put("entity_id", entityId);
        cv.put("entity_kind", entityKind);
        cv.put("lamport_seq", lamportSeq);
        cv.put("client_id", clientId != null ? clientId : "");
        cv.put("timestamp_ms", timestampMs);
        cv.put("deleted", deleted ? 1 : 0);
        cv.put("payload_json", payloadJson != null ? payloadJson : "{}");
        db.insertWithOnConflict("spirc_entities", null, cv, SQLiteDatabase.CONFLICT_REPLACE);
        return true;
    }

    private String readAllJson() {
        JSONArray arr = new JSONArray();
        SQLiteDatabase db = getReadableDatabase();
        try (Cursor c = db.rawQuery(
                "SELECT entity_id, entity_kind, lamport_seq, client_id, timestamp_ms, deleted, payload_json FROM spirc_entities",
                null
        )) {
            while (c.moveToNext()) {
                JSONObject o = new JSONObject();
                o.put("entityId", c.getString(0));
                o.put("entityKind", c.getInt(1));
                o.put("lamportSeq", c.getLong(2));
                o.put("clientId", c.getString(3));
                o.put("timestampMs", c.getLong(4));
                o.put("deleted", c.getInt(5) == 1);
                o.put("payloadJson", c.getString(6));
                arr.put(o);
            }
        } catch (Exception ignored) {
        }
        return arr.toString();
    }
}
