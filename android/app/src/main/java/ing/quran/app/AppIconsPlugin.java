package ing.quran.app;

import android.content.ComponentName;
import android.content.pm.ActivityInfo;
import android.content.pm.PackageManager;
import android.os.Build;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.Map;

@CapacitorPlugin(name = "AppIcons")
public class AppIconsPlugin extends Plugin {
    private static final String PRIMARY = "AppIcon";

    // Only launcher aliases declared by our own APK may be toggled.
    @SuppressWarnings("deprecation")
    private Map<String, ComponentName> aliases(PackageManager pm) throws PackageManager.NameNotFoundException {
        String pkg = getContext().getPackageName();
        String prefix = pkg + ".launcher.";
        Map<String, ComponentName> icons = new LinkedHashMap<>();
        for (ActivityInfo info : pm.getPackageInfo(pkg,
                PackageManager.GET_ACTIVITIES | PackageManager.MATCH_DISABLED_COMPONENTS).activities) {
            if (info.name.startsWith(prefix) && MainActivity.class.getName().equals(info.targetActivity)) {
                icons.put(info.name.substring(prefix.length()), new ComponentName(pkg, info.name));
            }
        }
        return icons;
    }

    private boolean active(PackageManager pm, Map.Entry<String, ComponentName> entry) {
        int state = pm.getComponentEnabledSetting(entry.getValue());
        return state == PackageManager.COMPONENT_ENABLED_STATE_ENABLED ||
            (state == PackageManager.COMPONENT_ENABLED_STATE_DEFAULT && PRIMARY.equals(entry.getKey()));
    }

    @PluginMethod
    public void list(PluginCall call) {
        try {
            PackageManager pm = getContext().getPackageManager();
            JSArray names = new JSArray();
            JSObject result = new JSObject().put("primary", PRIMARY);
            for (Map.Entry<String, ComponentName> entry : aliases(pm).entrySet()) {
                if (!PRIMARY.equals(entry.getKey())) names.put(entry.getKey());
                if (active(pm, entry)) result.put("selected", entry.getKey());
            }
            result.put("names", names);
            call.resolve(result);
        } catch (Exception error) {
            call.reject("Cannot list app icons", error);
        }
    }

    @PluginMethod
    public void select(PluginCall call) {
        try {
            PackageManager pm = getContext().getPackageManager();
            Map<String, ComponentName> icons = aliases(pm);
            String name = call.getString("name");
            ComponentName next = icons.get(name);
            if (next == null) {
                call.reject("Icon unavailable");
                return;
            }
            ArrayList<ComponentName> previous = new ArrayList<>();
            for (Map.Entry<String, ComponentName> entry : icons.entrySet()) {
                if (!name.equals(entry.getKey()) && active(pm, entry)) previous.add(entry.getValue());
            }
            int on = PackageManager.COMPONENT_ENABLED_STATE_ENABLED;
            int off = PackageManager.COMPONENT_ENABLED_STATE_DISABLED;
            int flags = PackageManager.DONT_KILL_APP;
            if (Build.VERSION.SDK_INT >= 33) {
                ArrayList<PackageManager.ComponentEnabledSetting> changes = new ArrayList<>();
                changes.add(new PackageManager.ComponentEnabledSetting(next, on, flags));
                for (ComponentName old : previous) {
                    changes.add(new PackageManager.ComponentEnabledSetting(old, off, flags));
                }
                pm.setComponentEnabledSettings(changes);
            } else {
                // Never disable the only entry point, even if the process is stopped mid-change.
                pm.setComponentEnabledSetting(next, on, flags);
                for (ComponentName old : previous) pm.setComponentEnabledSetting(old, off, flags);
            }
            call.resolve();
        } catch (Exception error) {
            call.reject("Cannot change app icon", error);
        }
    }
}
