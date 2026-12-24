// Every load the player can haul. This is the file to edit for balance and new levels.
//   lanes   3-7           par     seconds the trip takes at full governed speed
//   slack   deadline = par * slack
//   trucks  how many slow vehicles to keep on the road around you
//   cars    seconds between impatient cars arriving from behind
//   anger   how fast tempers rise       ramDmg  damage per ram
//   fragile multiplies all damage       hunt    enraged cars may follow you across lanes
(function (root) {
  root.JOBS = [
    { id: 'gnomes', cargo: '412 garden gnomes', to: 'Dry Gulch', env: 'desert', start: 9 * 60,
      note: 'Hand-painted. They face backwards so they can judge the traffic.',
      lanes: 3, par: 62, slack: 1.24, trucks: 6, cars: 4.2, anger: 0.8, ramDmg: 14, fragile: 1, hunt: 0,
      win: 'All gnomes accounted for. One has a new expression.', late: 'The garden show ended. The gnomes were told in the van.' },
    { id: 'yogurt', cargo: '9 tons of yogurt', to: 'Lower Butterfield', env: 'farm', start: 11 * 60,
      note: 'Refrigeration unit is "mostly fine". Please do not dawdle.',
      lanes: 4, par: 70, slack: 1.24, trucks: 10, cars: 3.2, anger: 0.95, ramDmg: 16, fragile: 1, hunt: 0,
      win: 'Still yogurt on arrival. Legally, that is the bar.', late: 'It is now cheese. The customer did not order cheese.' },
    { id: 'cake', cargo: 'One wedding cake', to: 'Pine Chapel', env: 'pines', start: 13 * 60,
      note: 'Nine feet tall. Fragile: every bump counts for half again as much.',
      lanes: 4, par: 72, slack: 1.23, trucks: 10, cars: 3.0, anger: 1.0, ramDmg: 16, fragile: 1.5, hunt: 0,
      win: 'The bride cried. Good crying, we checked.', late: 'They cut a sandwich instead. It was a nice ceremony.' },
    { id: 'chairs', cargo: '60 office chairs', to: 'Midtown', env: 'city', start: 16 * 60 + 30,
      note: 'Rush hour. Nobody locked the casters.',
      lanes: 5, par: 78, slack: 1.28, trucks: 14, cars: 2.2, anger: 1.1, ramDmg: 16, fragile: 1, hunt: 1,
      win: 'Everyone can sit down now. The meeting may begin.', late: 'The meeting was held standing. It took four minutes. They kept it.' },
    { id: 'bees', cargo: '2 million bees', to: 'Clover County', env: 'night', start: 21 * 60,
      note: 'Night haul. The bees are calm. Please set a similar example.',
      lanes: 6, par: 82, slack: 1.26, trucks: 17, cars: 1.9, anger: 1.25, ramDmg: 17, fragile: 1, hunt: 1,
      win: 'Bee count is within tolerance. Do not open the cab vents.', late: 'The clover waited as long as it could.' },
    { id: 'truck', cargo: 'Another truck', to: 'Truck Pass', env: 'snow', start: 7 * 60,
      note: 'It broke down passing a truck. Seven lanes. No further questions.',
      lanes: 7, par: 90, slack: 1.28, trucks: 21, cars: 1.6, anger: 1.35, ramDmg: 17, fragile: 1, hunt: 1,
      win: 'A truck, passing trucks, carrying a truck. Dispatch is speechless.', late: 'The other truck got a ride with someone faster.' }
  ];
})(typeof window !== 'undefined' ? window : module.exports);
