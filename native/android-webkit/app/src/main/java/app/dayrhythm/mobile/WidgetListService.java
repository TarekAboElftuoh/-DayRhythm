package app.dayrhythm.mobile;

import android.appwidget.AppWidgetManager;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.widget.RemoteViewsService;

/** One RemoteViewsService for every list widget; {@code list_kind} picks the factory. */
public class WidgetListService extends RemoteViewsService {
    static final String EXTRA_LIST_KIND = "list_kind";
    static final String KIND_TASKS = "tasks";

    /** The data URI keeps Android from sharing one factory between widgets. */
    static Intent intentFor(Context context, String kind, int widgetId) {
        return new Intent(context, WidgetListService.class)
                .putExtra(EXTRA_LIST_KIND, kind)
                .putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, widgetId)
                .setData(Uri.parse("dayrhythm://widget/" + kind + "/" + widgetId));
    }

    @Override
    public RemoteViewsFactory onGetViewFactory(Intent intent) {
        int widgetId = intent.getIntExtra(AppWidgetManager.EXTRA_APPWIDGET_ID,
                AppWidgetManager.INVALID_APPWIDGET_ID);
        // "tasks" is the only kind so far.
        return new TasksListFactory(getApplicationContext(), widgetId);
    }
}
