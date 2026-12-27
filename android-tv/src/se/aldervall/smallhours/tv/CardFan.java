package se.aldervall.smallhours.tv;

import android.content.Context;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.RectF;
import android.view.View;
import android.view.animation.Interpolator;
import android.view.animation.PathInterpolator;

/**
 * The four Smallhours cards, opening and closing like a fan while something loads. The page shows the
 * same picture (public/css/card-loader.css): sizes, angles and the 2.2 s must stay in step. Both follow
 * the clock, so the cards do not jump when the page takes over. It draws only while it can be seen, and
 * needs no Android animator: those stand still on a TV whose animations are switched off.
 */
final class CardFan extends View {
    private static final long PERIOD_MS = 2200;
    /** The fan in units of the logo's drawing; the cards turn around a point below them. */
    static final float WIDE = 90f;
    static final float HIGH = 54f;
    private static final float PIVOT = 53.25f;
    private static final float[] SHUT = { -4.5f, -1.5f, 1.5f, 4.5f };
    private static final float[] OPEN = { -45f, -15f, 15f, 45f };
    private static final int[] COLORS = {
        Color.rgb(56, 189, 248), Color.rgb(167, 139, 250), Color.rgb(251, 113, 133), Color.rgb(250, 204, 21)
    };
    private static final int NAVY = Color.rgb(11, 21, 48);

    private final Interpolator ease = new PathInterpolator(0.37f, 0f, 0.63f, 1f);
    private final Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final RectF outer = new RectF(-12.25f, 0f, 12.25f, 38.5f);
    private final RectF inner = new RectF(-9.75f, 2.5f, 9.75f, 36f);
    private boolean moving = true;

    CardFan(Context context) {
        super(context);
    }

    /** Still, as in the logo, when there is an error to read and nothing is loading. */
    void setMoving(boolean on) {
        moving = on;
        invalidate();
    }

    /** How far open: 0 shut, 1 wide open. */
    private float open(long now) {
        float t = (now % PERIOD_MS) / (float) PERIOD_MS;
        if (t < 0.08f) return 0f;
        if (t < 0.5f) return ease.getInterpolation((t - 0.08f) / 0.42f);
        if (t < 0.58f) return 1f;
        return 1f - ease.getInterpolation((t - 0.58f) / 0.42f);
    }

    @Override
    protected void onDraw(Canvas canvas) {
        float k = getWidth() / WIDE;
        float open = moving ? open(System.currentTimeMillis()) : 0.533f;
        canvas.translate(getWidth() / 2f, 0f);
        canvas.scale(k, k);
        for (int i = 0; i < 4; i++) {
            canvas.save();
            canvas.rotate(SHUT[i] + (OPEN[i] - SHUT[i]) * open, 0f, PIVOT);
            paint.setColor(NAVY);
            canvas.drawRoundRect(outer, 6.25f, 6.25f, paint);
            paint.setColor(COLORS[i]);
            canvas.drawRoundRect(inner, 3.75f, 3.75f, paint);
            if (i == 3) {
                paint.setColor(NAVY);
                canvas.drawCircle(-1f, 17.25f, 7f, paint);
                paint.setColor(COLORS[i]);
                canvas.drawCircle(2.3f, 14.45f, 5.9f, paint);
            }
            canvas.restore();
        }
        if (moving) postInvalidateOnAnimation();
    }
}
