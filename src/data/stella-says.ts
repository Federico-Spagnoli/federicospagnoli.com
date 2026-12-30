// Cosa dicono gli amici quando li tocchi. {name} diventa il nome della persona.
export const says = {
  // ha già fatto, ma il fuoco è spento
  waiting: ["I'm done. Just keeping the seat warm.", "Your turn. I'll wait.", "We're close. Don't let it stay dark.", 'Cold night. Good company, though.'],
  // deve ancora fare
  late: ["Not yet. I'm getting to it.", 'Give me an hour.', "I haven't forgotten.", "It's on my list for tonight.", "Don't light it without me."],
  // il fuoco è acceso
  warm: ['Everyone showed up today.', 'This is my favourite part of the day.', 'Same time tomorrow?', 'Worth it.', 'Look how far we got.'],
  // in pausa
  asleep: ['{name} is taking a break.'],
  // non ha ancora scelto una challenge
  empty: ['{name} is still choosing a challenge.'],
  // promemoria del giorno, dal primo al settimo: {x} è ciò che c'è da fare
  remind: ['Today: {x}.', 'The fire is getting low. {x} keeps it going.', '{x}. Then the day is yours.', 'Still time today: {x}.', 'It only takes one day to start again: {x}.', 'Your seat is still here. {x}.', 'Last reminder. Come back whenever you like: {x}.'],
};
