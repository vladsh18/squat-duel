// What the game calls someone who has not given a name yet. Short, friendly, and easy to tell apart on the screen.
export const ANIMALS = [['Fox', 'שועל'], ['Panda', 'פנדה'], ['Tiger', 'טיגריס'], ['Koala', 'קואלה'], ['Eagle', 'עיט'], ['Dolphin', 'דולפין'],
  ['Zebra', 'זברה'], ['Lion', 'אריה'], ['Falcon', 'בז'], ['Otter', 'לוטרה'], ['Bear', 'דוב'], ['Penguin', 'פינגווין'], ['Leopard', 'נמר'],
  ['Kangaroo', 'קנגורו'], ['Gorilla', 'גורילה'], ['Llama', 'למה'], ['Owl', 'ינשוף'], ['Rhino', 'קרנף'], ['Wolf', 'זאב'], ['Turtle', 'צב']];
// One that nobody has. taken: names in use. After all of them come "Fox 2" and so on.
export function madeName(lang, taken, random = Math.random){
  const all = ANIMALS.map(a => a[Number(lang === 'he')]);
  for (let n = 1; ; n++){
    const free = all.map(a => n > 1 ? `${a} ${n}` : a).filter(a => !taken.includes(a));
    if (free.length) return free[Math.floor(random() * free.length)];
  }
}

// Common first names, so a spoken name can be matched instead of guessed from
// scratch. Names that are not here still work: they are written as heard and
// confirmed out loud. Add your own freely.
export const NAMES = {
  en: `Adam Alex Alice Amir Amit Amy Andrew Anna Ariel Asaf Avi Ben Benjamin Brian Carol Charlie Chris Dan Dana Daniel
    David Dina Dor Ella Emily Emma Eric Eva Eyal Gal George Gil Grace Guy Hannah Harry Henry Ido Itai Jack Jacob
    James Jane Jason Jen Jessica John Jonathan Joseph Josh Julia Karen Kate Kevin Laura Lee Leo Liam Lily Lior Lisa
    Lucas Lucy Maria Mark Mary Matt Maya Max Mia Michael Michal Michelle Mike Naomi Nick Nina Noa Noam Olga Oliver
    Olivia Omer Oren Paul Peter Rachel Ran Rebecca Robert Ron Rose Ruth Ryan Sam Sara Shira Simon Sophia Steve Tal
    Tamar Thomas Tim Tom Tomer Victor Vlad William Yael Yossi Yuval Zoe`.split(/\s+/),
  he: `אבי אביב אביגיל אברהם אדם אוהד אופיר אור אורי אורית אורלי אורן איגור אייל אילן אילנה איתי איתמר אלה אלון אלונה אלי אליה
    אלכס אלעד אמיר אמית אנה אסף אפרת אריאל אריה בועז בן ברק גיא גיל גילי גל דביר דוד דולב דור דין דן דנה דניאל דפנה הדס הדר
    הילה ולאד ורד זיו חגי חיים חן טל יאיר יהודה יהונתן יואב יובל יוסי יוסף יעל יעקב יפעת ירדן כרמל לאה ליאור ליאת ליה לירון
    מאיה מור מיה מיכאל מיכל מירב משה מתן נדב נועה נועם נטע ניר ניצן נתן סיגל סער עדי עדן ענבל ענת עומר עידו עידן עמית ערן
    פיטר צחי קארין קרן רוני רועי רון רונן רותם רחל ריטה רן רות שגיא שחר שי שיר שירה שיר שלומי שמעון שני שרה שרון תום תומר תמר`.split(/\s+/),
};
