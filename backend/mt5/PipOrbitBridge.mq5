// Read-only bridge: sends quotes, candles and the economic calendar to the PipOrbit backend. Never trades.
#property strict
input string Url = "http://127.0.0.1:8787/bridge";
input string Token = "change-me";
string Symbols[] = {"EURUSD","GBPUSD","AUDUSD","NZDUSD","USDJPY","USDCHF","USDCAD","XAUUSD","XAGUSD"};
string wanted = "";
datetime lastCalendar = 0;

int OnInit() { for(int i=0;i<ArraySize(Symbols);i++) SymbolSelect(Symbols[i],true); EventSetTimer(2); return INIT_SUCCEEDED; }
void OnDeinit(const int r) { EventKillTimer(); }

string Esc(string s) { StringReplace(s,"\\","\\\\"); StringReplace(s,"\"","\\\""); return s; }
ENUM_TIMEFRAMES Tf(string s) {
  if(s=="M1") return PERIOD_M1; if(s=="M5") return PERIOD_M5; if(s=="M15") return PERIOD_M15; if(s=="M30") return PERIOD_M30;
  if(s=="H4") return PERIOD_H4; if(s=="D1") return PERIOD_D1; if(s=="W1") return PERIOD_W1; if(s=="MN") return PERIOD_MN1; return PERIOD_H1;
}

void OnTimer() {
  string q="", c="", cal="";
  for(int i=0;i<ArraySize(Symbols);i++) {
    MqlTick t; string s=Symbols[i];
    if(!SymbolInfoTick(s,t) || t.bid<=0) continue;
    double open=iOpen(s,PERIOD_D1,0);
    q+=(q==""?"":",")+StringFormat("{\"symbol\":\"%s\",\"bid\":%.8f,\"ask\":%.8f,\"digits\":%d,\"category\":\"%s\",\"change\":%.2f,\"age\":%d}",
      s,t.bid,t.ask,(int)SymbolInfoInteger(s,SYMBOL_DIGITS),StringFind(s,"XA")==0?"Metals":"Forex",
      open>0?(t.bid-open)/open*100:0,(int)MathMax(0,TimeTradeServer()-t.time));
  }
  string keys[]; int n=StringSplit(wanted,';',keys);
  for(int k=0;k<n;k++) {
    string p[]; if(StringSplit(keys[k],',',p)!=2) continue;
    MqlRates r[]; int got=CopyRates(p[0],Tf(p[1]),0,48,r); if(got<=0) continue;
    string bars="";
    for(int i=0;i<got;i++) bars+=(i?",":"")+StringFormat("{\"time\":%I64d,\"open\":%.8f,\"high\":%.8f,\"low\":%.8f,\"close\":%.8f,\"volume\":%I64d}",(long)r[i].time,r[i].open,r[i].high,r[i].low,r[i].close,r[i].tick_volume);
    c+=(c==""?"":",")+"{\"key\":\""+keys[k]+"\",\"bars\":["+bars+"]}";
  }
  if(TimeLocal()-lastCalendar>300) {
    lastCalendar=TimeLocal(); MqlCalendarValue v[]; int added=0;
    CalendarValueHistory(v,TimeTradeServer()-3600,TimeTradeServer()+86400*2);
    for(int i=0;i<ArraySize(v) && added<40;i++) {
      MqlCalendarEvent e; MqlCalendarCountry co;
      if(!CalendarEventById(v[i].event_id,e) || e.importance<CALENDAR_IMPORTANCE_MODERATE || !CalendarCountryById(e.country_id,co)) continue;
      cal+=(added++?",":"")+"{\"time\":\""+TimeToString(v[i].time)+"\",\"currency\":\""+co.currency+"\",\"name\":\""+Esc(e.name)+"\",\"high\":"+(e.importance==CALENDAR_IMPORTANCE_HIGH?"true":"false")+"}";
    }
  }
  char body[], res[]; string headers;
  int len=StringToCharArray("{\"quotes\":["+q+"],\"candles\":["+c+"],\"calendar\":["+cal+"]}",body,0,WHOLE_ARRAY,CP_UTF8);
  ArrayResize(body,len-1);
  int code=WebRequest("POST",Url,"Content-Type: application/json\r\nx-bridge-token: "+Token+"\r\n",5000,body,res,headers);
  if(code==200) wanted=CharArrayToString(res,0,WHOLE_ARRAY,CP_UTF8); else Print("Bridge HTTP ",code," err ",GetLastError());
}
