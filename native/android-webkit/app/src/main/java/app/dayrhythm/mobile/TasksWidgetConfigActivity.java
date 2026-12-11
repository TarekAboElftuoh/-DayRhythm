package app.dayrhythm.mobile;

import android.app.Activity;
import android.appwidget.AppWidgetManager;
import android.content.Intent;
import android.os.Bundle;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;

import org.json.JSONArray;
import org.json.JSONObject;

/** Picks what a Tasks widget shows. Opened when it is placed and again on "reconfigure". */
public class TasksWidgetConfigActivity extends Activity {
    private int widgetId = AppWidgetManager.INVALID_APPWIDGET_ID;
    private JSONObject snapshot;
    private WidgetThemeBinder theme;
    private LinearLayout taskList;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        setResult(RESULT_CANCELED);
        widgetId = getIntent().getIntExtra(AppWidgetManager.EXTRA_APPWIDGET_ID,
                AppWidgetManager.INVALID_APPWIDGET_ID);
        if (widgetId == AppWidgetManager.INVALID_APPWIDGET_ID) {
            finish();
            return;
        }
        snapshot = WidgetStore.snapshot(this);
        theme = new WidgetThemeBinder(WidgetStore.isSun(snapshot));
        applyChrome();
        setContentView(buildContent());
    }

    private void applyChrome() {
        int background = theme.sun ? 0xFFEEF1F4 : 0xFF000000;
        getWindow().setStatusBarColor(background);
        getWindow().setNavigationBarColor(background);
        getWindow().getDecorView().setBackgroundColor(background);
        getWindow().getDecorView().setSystemUiVisibility(theme.sun
                ? View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR
                : 0);
    }

    private View buildContent() {
        LinearLayout column = new LinearLayout(this);
        column.setOrientation(LinearLayout.VERTICAL);
        column.setLayoutDirection(View.LAYOUT_DIRECTION_RTL);
        column.setPadding(dp(28), dp(24), dp(28), dp(24));

        TextView heading = label("ويدجت المهام", 20, theme.text);
        column.addView(heading);

        String mode = WidgetStore.mode(this, widgetId);
        column.addView(option("مهام اليوم", WidgetStore.MODE_TODAY.equals(mode),
                v -> save(WidgetStore.MODE_TODAY, "")));
        column.addView(option("مهمة معيّنة", WidgetStore.MODE_SINGLE.equals(mode),
                v -> taskList.setVisibility(View.VISIBLE)));

        taskList = new LinearLayout(this);
        taskList.setOrientation(LinearLayout.VERTICAL);
        taskList.setPaddingRelative(dp(16), 0, 0, 0);
        taskList.setVisibility(WidgetStore.MODE_SINGLE.equals(mode) ? View.VISIBLE : View.GONE);
        fillTasks();
        column.addView(taskList);

        column.addView(option("الأولوية العالية", WidgetStore.MODE_HIGH.equals(mode),
                v -> save(WidgetStore.MODE_HIGH, "")));

        ScrollView scroll = new ScrollView(this);
        scroll.setFillViewport(true);
        scroll.addView(column);
        return scroll;
    }

    private void fillTasks() {
        JSONArray tasks = snapshot == null ? null : snapshot.optJSONArray("tasks");
        String current = WidgetStore.taskId(this, widgetId);
        for (int i = 0; tasks != null && i < tasks.length(); i++) {
            JSONObject task = tasks.optJSONObject(i);
            if (task == null) continue;
            String id = task.optString("id");
            boolean selected = id.equals(current);
            if (task.optBoolean("completed") && !selected) continue;
            taskList.addView(option(task.optString("title"), selected,
                    v -> save(WidgetStore.MODE_SINGLE, id)));
        }
        if (taskList.getChildCount() == 0) {
            taskList.addView(label("مفيش مهام مفتوحة — افتح التطبيق للمزامنة", 14, theme.muted));
        }
    }

    private TextView label(String value, int sp, int color) {
        TextView view = new TextView(this);
        view.setText(value);
        view.setTextSize(sp);
        view.setTextColor(color);
        view.setTextAlignment(View.TEXT_ALIGNMENT_VIEW_START);
        view.setPadding(0, dp(8), 0, dp(8));
        return view;
    }

    private TextView option(String value, boolean selected, View.OnClickListener onClick) {
        TextView view = label(value, 16, selected ? theme.accent : theme.text);
        view.setBackgroundResource(selected ? theme.aquaPill() : theme.pill());
        view.setGravity(Gravity.CENTER_VERTICAL | Gravity.START);
        view.setMinHeight(dp(52));
        view.setPadding(dp(16), dp(12), dp(16), dp(12));
        view.setOnClickListener(onClick);
        LinearLayout.LayoutParams params = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        params.topMargin = dp(8);
        view.setLayoutParams(params);
        return view;
    }

    private void save(String mode, String taskId) {
        WidgetStore.saveConfig(this, widgetId, mode, taskId);
        // The system skips the first onUpdate for configurable widgets, so draw it here.
        WidgetActionReceiver.refreshWidgets(this);
        setResult(RESULT_OK, new Intent().putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, widgetId));
        finish();
    }

    private int dp(int value) {
        return Math.round(value * getResources().getDisplayMetrics().density);
    }
}
