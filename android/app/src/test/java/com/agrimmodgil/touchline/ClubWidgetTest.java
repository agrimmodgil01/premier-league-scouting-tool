package com.agrimmodgil.touchline;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertTrue;

import android.app.job.JobScheduler;
import android.appwidget.AppWidgetManager;
import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.widget.RemoteViews;
import java.io.File;
import java.io.FileOutputStream;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.Arrays;
import java.util.Collections;
import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.RuntimeEnvironment;
import org.robolectric.Shadows;
import org.robolectric.annotation.Config;
import org.robolectric.annotation.GraphicsMode;
import org.robolectric.shadows.ShadowAppWidgetManager;

/** The widgets, from the schedule to the drawn picture. Set WIDGET_PICTURES to a folder to look at them. */
@RunWith(RobolectricTestRunner.class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk=35,qualifiers="w412dp-h915dp-xxhdpi")
public class ClubWidgetTest {
    private static final ZoneId UTC=ZoneOffset.UTC;
    private static final String EARLY="2030-01-05T15:00:00Z",LATE="2030-01-05T17:30:00Z";

    private static long at(String time) { return Instant.parse(time).toEpochMilli(); }
    private static JSONArray goal(JSONArray goals,String name,String minute,String kind,String time) throws Exception {
        return goals.put(new JSONObject().put("name",name).put("minute",minute).put("kind",kind).put("at",time));
    }

    /** Arsenal (3) at home to Ipswich (40), with Chelsea (8) and Everton (11) later that day. */
    private static JSONObject schedule() throws Exception {
        JSONArray matches=new JSONArray()
            .put(new JSONArray("['1000001',1,3,8,'2029-12-20T15:00:00Z',0,2,1]"))
            .put(new JSONArray("['1000002',1,11,40,'2029-12-20T15:00:00Z',0,0,0]"))
            .put(new JSONArray("['1000003',2,40,3,'2029-12-28T15:00:00Z',0,1,1]"))
            .put(new JSONArray().put("1000004").put(3).put(3).put(40).put(EARLY).put(0))
            .put(new JSONArray().put("1000005").put(3).put(8).put(11).put(LATE).put(0))
            .put(new JSONArray("['1000006',4,8,3,'2030-01-12T15:00:00Z',0]"))
            .put(new JSONArray("['1000007',5,11,3,null,1]"));
        return new JSONObject().put("leagues",new JSONArray().put(new JSONObject().put("id","premier-league")
            .put("clubs",new JSONArray("[[3,'Arsenal'],[40,'Ipswich Town'],[8,'Chelsea'],[11,'Everton']]")).put("matches",matches)));
    }
    private static ClubDay day(JSONObject seen,String now) throws Exception {
        return new ClubDay(schedule(),"premier-league",3,seen,at(now),UTC);
    }
    private static JSONObject score(int home,int away,String clock) throws Exception {
        return new JSONObject().put("1000004",new JSONObject().put("home",home).put("away",away).put("clock",clock));
    }

    @Test public void theClubsNextLiveOrFinishedMatchIsShown() throws Exception {
        JSONObject none=new JSONObject();
        // A result stays for twelve hours after kickoff, then the next match takes over.
        assertEquals("1000003",day(none,"2029-12-29T02:00:00Z").main.id);
        ClubDay before=day(none,"2029-12-29T04:00:00Z");
        assertEquals("1000004",before.main.id);
        assertEquals("WD",before.form);
        assertEquals("1000004 1000005",ids(before,"2029-12-29T04:00:00Z"));
        ClubDay during=day(score(2,0,"62′"),"2030-01-05T16:10:00Z");
        assertTrue(during.main.live);
        assertEquals("62′",during.main.clock);
        assertEquals("WD",during.form);
        ClubDay after=day(score(2,0,"FT"),"2030-01-05T19:30:00Z");
        assertEquals("1000004",after.main.id);
        assertTrue(after.main.done);
        assertEquals("WDW",after.form);
        assertEquals(1,after.place);
        assertEquals(7,after.points);
        assertEquals("1000006",day(score(2,0,"FT"),"2030-01-06T09:00:00Z").main.id);
        // A match without a score yet is still on, and one that was never played does not stay on.
        assertTrue(day(none,"2030-01-05T15:01:00Z").main.live);
        assertEquals("1000006",day(none,"2030-01-05T20:00:00Z").main.id);
    }
    @Test public void aLoneMatchBringsTheRestOfItsMatchweek() throws Exception {
        JSONObject schedule=schedule();
        JSONArray matches=schedule.getJSONArray("leagues").getJSONObject(0).getJSONArray("matches");
        matches.getJSONArray(4).put(4,"2030-01-07T20:00:00Z");
        String now="2030-01-05T09:00:00Z";
        assertEquals("1000004 1000005",ids(new ClubDay(schedule,"premier-league",3,new JSONObject(),at(now),UTC),now));
        // Not one that was moved to another month.
        matches.getJSONArray(4).put(4,"2030-02-07T20:00:00Z");
        assertEquals("1000004",ids(new ClubDay(schedule,"premier-league",3,new JSONObject(),at(now),UTC),now));
    }

    private static String ids(ClubDay day,String now) {
        StringBuilder ids=new StringBuilder();
        for (ClubDay.Game g:day.matchday(3,at(now))) ids.append(ids.length()==0?"":" ").append(g.id);
        return ids.toString();
    }

    @Test public void theLeaguesOwnTableWins() throws Exception {
        JSONObject schedule=schedule();
        schedule.getJSONArray("leagues").getJSONObject(0).put("table",new JSONArray("[[8,1,9],[3,2,4]]"));
        ClubDay day=new ClubDay(schedule,"premier-league",3,new JSONObject(),at("2030-01-01T12:00:00Z"),UTC);
        assertEquals(2,day.place);
        assertEquals(4,day.points);
        assertEquals("1st 2nd 3rd 4th 11th 12th 13th 21st 22nd",String.join(" ",ClubDay.ordinal(1),ClubDay.ordinal(2),ClubDay.ordinal(3),
            ClubDay.ordinal(4),ClubDay.ordinal(11),ClubDay.ordinal(12),ClubDay.ordinal(13),ClubDay.ordinal(21),ClubDay.ordinal(22)));
    }

    @Test public void widgetsWakeWhenSomethingCanChange() throws Exception {
        ClubDay day=day(new JSONObject(),"2030-01-05T13:30:00Z");
        assertEquals(at("2030-01-05T14:00:00Z"),day.nextChange(at("2030-01-05T13:30:00Z")));
        assertEquals(at(EARLY)+20000L,day.nextChange(at("2030-01-05T14:30:00Z")));
        assertEquals(at(LATE)+20000L,day.nextChange(at("2030-01-05T16:00:00Z")));
        assertEquals(at("2030-01-02T00:00:30Z"),day(new JSONObject(),"2030-01-01T22:00:00Z").nextChange(at("2030-01-01T22:00:00Z")));
    }

    @Test public void scorersFallUnderOneNameWithTheirMinutes() throws Exception {
        JSONArray goals=goal(goal(goal(new JSONArray(),"Kai Havertz","14′","Goal",""),"Micky van de Ven","29′","Own",""),"Kai Havertz","33′","Penalty","");
        assertEquals(Arrays.asList("Havertz\u00a014′, 33′\u00a0(pen)","van de Ven\u00a029′\u00a0(OG)"),ClubDay.scorers(goals,3));
        goal(goal(goals,"Viktor Gyökeres","61′","Goal",""),"","70′","Goal","");
        assertEquals(Arrays.asList("Havertz\u00a014′, 33′\u00a0(pen)","van de Ven\u00a029′\u00a0(OG)","+2 more"),ClubDay.scorers(goals,3));
        assertEquals(Collections.singletonList("Goal 70′"),ClubDay.scorers(goal(new JSONArray(),"","70′","Goal",""),3));
        assertEquals(Collections.singletonList("Havertz, van de Ven\u00a0(OG), Gyökeres, Goal"),ClubDay.scorers(goals,1));
        assertEquals("Man City",ClubDay.shortName("Manchester City",new JSONArray("['Man City']")));
        assertEquals("Everton",ClubDay.shortName("Everton",new JSONArray("['Toffees']")));
    }

    @Config(sdk={26,31,35})
    @Test public void everyWidgetDrawsInEverySituation() throws Exception {
        Context c=RuntimeEnvironment.getApplication();
        c.getSharedPreferences("club-widget",Context.MODE_PRIVATE).edit().putString("league","premier-league").putInt("code",3).commit();
        JSONObject live=score(4,2,"62′"),done=score(4,2,"FT");
        for (JSONObject seen:new JSONObject[]{live,done}) seen.getJSONObject("1000004")
            .put("homeGoals",goal(goal(goal(new JSONArray(),"Kai Havertz","14′","Goal","1"),"Bukayo Saka","38′","Penalty","2"),"Kai Havertz","58′","Goal","4"))
            .put("awayGoals",goal(goal(new JSONArray(),"Liam Delap","45+2′","Goal","3"),"William Saliba","61′","Own","5"));
        String[][] states={{"before","2030-01-05T09:00:00Z"},{"soon","2030-01-05T14:20:00Z"},{"live","2030-01-05T16:10:00Z"},{"done","2030-01-05T17:10:00Z"}};
        for (String[] state:states) {
            long now=at(state[1]);
            ClubDay day=day("live".equals(state[0])?live:"done".equals(state[0])?done:new JSONObject(),state[1]);
            for (Class<?> kind:new Class<?>[]{ClubWidget.Scoreboard.class,ClubWidget.Club.class,ClubWidget.Matchday.class})
                for (int[] size:new int[][]{{358,172},{172,172},{358,232},{320,120}}) {
                    RemoteViews views=ClubWidget.size(c,kind,day,now,size[0],size[1]);
                    save(ClubWidget.paint(c,views,size[0],size[1]),kind.getSimpleName()+"-"+state[0]+"-"+size[0]+"x"+size[1]);
                }
        }
    }
    @Test public void aPlacedWidgetFollowsTheChosenClub() throws Exception {
        Context c=RuntimeEnvironment.getApplication();
        JobScheduler jobs=c.getSystemService(JobScheduler.class);
        ClubWidget.handle(c,new JSONObject("{type:'club',league:'premier-league',code:3}"));
        assertTrue(jobs.getAllPendingJobs().isEmpty()); // Nothing runs for a phone without a widget.
        ShadowAppWidgetManager manager=Shadows.shadowOf(AppWidgetManager.getInstance(c));
        int id=manager.createWidget(ClubWidget.Club.class,R.layout.widget_empty);
        for (int i=0;i<100 && jobs.getAllPendingJobs().isEmpty();i++) Thread.sleep(50);
        assertEquals(1,jobs.getAllPendingJobs().size());
        assertTrue(manager.getViewFor(id).getContentDescription().toString().contains("Arsenal"));
        for (String broken:new String[]{"{type:'widget',kind:'other'}","{type:'club',league:'../x',code:8}"}) ClubWidget.handle(c,new JSONObject(broken));
        assertEquals(3,c.getSharedPreferences("club-widget",Context.MODE_PRIVATE).getInt("code",0));
    }

    private static void save(Bitmap picture,String name) throws Exception {
        assertNotNull(picture);
        // The corner stays clear and the card is filled.
        assertEquals(name,0,Color.alpha(picture.getPixel(1,1)));
        assertEquals(name,255,Color.alpha(picture.getPixel(picture.getWidth()/2,8)));
        String folder=System.getenv("WIDGET_PICTURES");
        if (folder==null) return;
        try (FileOutputStream out=new FileOutputStream(new File(folder,name+".png"))) { picture.compress(Bitmap.CompressFormat.PNG,100,out); }
    }
}
