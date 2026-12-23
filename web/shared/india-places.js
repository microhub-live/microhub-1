/* Indian states / union territories and their cities (district headquarters, main industrial towns).
   Used for State -> City dropdowns, so city names are always spelt the same and filters work.
   A city that is missing can be added from the dropdown (＋ Other city); it is saved per state. */
(function (g) {
  "use strict";
  var C = {
    "Andhra Pradesh": "Visakhapatnam,Vijayawada,Guntur,Nellore,Kurnool,Tirupati,Kakinada,Rajahmundry,Kadapa,Anantapur,Eluru,Ongole,Srikakulam,Vizianagaram,Chittoor,Machilipatnam,Tenali,Proddatur,Hindupur,Bhimavaram,Nandyal,Adoni,Madanapalle,Guntakal,Dharmavaram,Gudivada,Narasaraopet,Tadepalligudem,Amaravati,Sri City,Parvathipuram,Puttaparthi,Rayachoti,Bapatla,Paderu,Amalapuram",
    "Arunachal Pradesh": "Itanagar,Naharlagun,Pasighat,Tawang,Ziro,Bomdila,Tezu,Along,Roing,Namsai,Changlang,Khonsa,Daporijo,Seppa",
    "Assam": "Guwahati,Dibrugarh,Silchar,Jorhat,Nagaon,Tinsukia,Tezpur,Bongaigaon,Dhubri,Diphu,North Lakhimpur,Karimganj,Sivasagar,Goalpara,Barpeta,Golaghat,Hailakandi,Mangaldoi,Nalbari,Kokrajhar,Dispur",
    "Bihar": "Patna,Gaya,Bhagalpur,Muzaffarpur,Purnia,Darbhanga,Bihar Sharif,Arrah,Begusarai,Katihar,Munger,Chhapra,Saharsa,Hajipur,Sasaram,Dehri,Siwan,Motihari,Nawada,Bettiah,Buxar,Kishanganj,Sitamarhi,Jamalpur,Jehanabad,Aurangabad (Bihar),Madhubani,Samastipur,Supaul,Lakhisarai",
    "Chhattisgarh": "Raipur,Bhilai,Durg,Bilaspur,Korba,Rajnandgaon,Raigarh,Jagdalpur,Ambikapur,Dhamtari,Mahasamund,Kanker,Janjgir,Kawardha,Bemetara,Balod,Mungeli,Naya Raipur",
    "Goa": "Panaji,Margao,Vasco da Gama,Mapusa,Ponda,Bicholim,Curchorem,Canacona,Quepem,Verna,Pernem,Sanguem",
    "Gujarat": "Ahmedabad,Vadodara,Surat,Rajkot,Bhavnagar,Jamnagar,Gandhinagar,Junagadh,Anand,Nadiad,Bharuch,Ankleshwar,Vapi,Valsad,Navsari,Mehsana,Morbi,Surendranagar,Gandhidham,Bhuj,Anjar,Mundra,Kandla,Porbandar,Palanpur,Patan,Himmatnagar,Modasa,Godhra,Dahod,Halol,Kalol,Sanand,Changodar,Bavla,Dholka,Viramgam,Savli,Waghodia,Padra,Karjan,Dabhoi,Por,Manjusar,Jarod,Bodeli,Chhota Udaipur,Rajpipla,Dahej,Jhagadia,Umbergaon,Sarigam,Silvassa (DNH),Bardoli,Kim,Hazira,Kosamba,Vyara,Ahwa,Amreli,Botad,Gondal,Jetpur,Dhoraji,Upleta,Veraval,Keshod,Mangrol,Una,Khambhat,Petlad,Borsad,Umreth,Kheda,Mahemdavad,Kadi,Visnagar,Unjha,Sidhpur,Deesa,Dhanera,Idar,Prantij,Lunawada,Santrampur,Balasinor,Kapadvanj,Dwarka,Khambhalia,Jamjodhpur,Dhrangadhra,Wankaner,Halvad,Mahuva,Palitana,Rajula,Sachin,Pandesara,Kathwada,Naroda,Vatva,Odhav,Chhatral,Mandal,Becharaji,Vithal Udyognagar,Ambli,Changa,Vallabh Vidyanagar",
    "Haryana": "Gurugram,Faridabad,Panipat,Ambala,Yamunanagar,Rohtak,Hisar,Karnal,Sonipat,Panchkula,Bhiwani,Sirsa,Bahadurgarh,Jind,Thanesar,Kaithal,Rewari,Palwal,Manesar,Dharuhera,Bawal,Jhajjar,Narnaul,Fatehabad,Hansi,Kurukshetra,Nuh,Charkhi Dadri,Kundli,Pinjore",
    "Himachal Pradesh": "Shimla,Solan,Baddi,Nalagarh,Parwanoo,Dharamshala,Mandi,Kullu,Manali,Hamirpur,Una,Bilaspur (HP),Chamba,Nahan,Paonta Sahib,Kangra,Palampur,Keylong,Reckong Peo",
    "Jharkhand": "Ranchi,Jamshedpur,Dhanbad,Bokaro Steel City,Deoghar,Hazaribagh,Giridih,Ramgarh,Phusro,Medininagar,Chaibasa,Dumka,Adityapur,Chas,Gumla,Lohardaga,Sahibganj,Pakur,Godda,Koderma,Chatra,Latehar,Simdega,Khunti,Seraikela",
    "Karnataka": "Bengaluru,Mysuru,Mangaluru,Hubballi,Dharwad,Belagavi,Kalaburagi,Ballari,Vijayapura,Shivamogga,Tumakuru,Davanagere,Udupi,Hassan,Mandya,Chitradurga,Kolar,Chikkamagaluru,Raichur,Bidar,Hosapete,Gadag,Bagalkot,Karwar,Chikkaballapur,Ramanagara,Hosur Road,Electronic City,Whitefield,Peenya,Bommasandra,Jigani,Doddaballapura,Nelamangala,Hoskote,Yelahanka,Madikeri,Chamarajanagar,Koppal,Haveri,Yadgir,Mallasandra",
    "Kerala": "Thiruvananthapuram,Kochi,Kozhikode,Thrissur,Kollam,Kannur,Alappuzha,Palakkad,Kottayam,Malappuram,Kasaragod,Pathanamthitta,Idukki,Kalpetta,Ernakulam,Kakkanad,Aluva,Perumbavoor,Thodupuzha,Vadakara,Guruvayur",
    "Madhya Pradesh": "Indore,Bhopal,Jabalpur,Gwalior,Ujjain,Sagar,Dewas,Satna,Ratlam,Rewa,Murwara (Katni),Singrauli,Burhanpur,Khandwa,Morena,Bhind,Chhindwara,Guna,Shivpuri,Vidisha,Chhatarpur,Damoh,Mandsaur,Khargone,Neemuch,Pithampur,Hoshangabad (Narmadapuram),Itarsi,Sehore,Betul,Seoni,Datia,Nagda,Dhar,Mandideep,Balaghat,Shahdol,Tikamgarh,Jhabua,Mandla",
    "Maharashtra": "Mumbai,Pune,Nagpur,Thane,Nashik,Aurangabad (Chhatrapati Sambhajinagar),Navi Mumbai,Solapur,Kolhapur,Amravati,Nanded,Sangli,Jalgaon,Akola,Latur,Dhule,Ahmednagar,Chandrapur,Parbhani,Ichalkaranji,Jalna,Bhiwandi,Panvel,Kalyan,Dombivli,Vasai-Virar,Mira-Bhayandar,Ulhasnagar,Satara,Ratnagiri,Sindhudurg,Wardha,Yavatmal,Beed,Osmanabad (Dharashiv),Gondia,Bhandara,Hingoli,Washim,Buldhana,Nandurbar,Gadchiroli,Palghar,Alibag,Chakan,Pimpri-Chinchwad,Bhosari,Talegaon,Ranjangaon,Hinjewadi,Baramati,Shirur,Tarapur,Boisar,Khopoli,Taloja,Butibori,Hingna,Sinnar,Satpur,Ambad,Waluj,Shendra,MIDC Turbhe",
    "Manipur": "Imphal,Thoubal,Bishnupur,Churachandpur,Ukhrul,Senapati,Kakching,Tamenglong,Chandel,Jiribam",
    "Meghalaya": "Shillong,Tura,Jowai,Nongstoin,Williamnagar,Baghmara,Nongpoh,Resubelpara,Mawkyrwat",
    "Mizoram": "Aizawl,Lunglei,Champhai,Serchhip,Kolasib,Saiha,Lawngtlai,Mamit",
    "Nagaland": "Kohima,Dimapur,Mokokchung,Tuensang,Wokha,Zunheboto,Mon,Phek,Kiphire,Longleng,Peren",
    "Odisha": "Bhubaneswar,Cuttack,Rourkela,Berhampur,Sambalpur,Puri,Balasore,Bhadrak,Baripada,Jharsuguda,Jeypore,Angul,Dhenkanal,Kendrapara,Jajpur,Paradip,Rayagada,Koraput,Bargarh,Bolangir,Kalahandi (Bhawanipatna),Keonjhar,Sundargarh,Talcher,Khurda,Nayagarh,Phulbani,Malkangiri,Nabarangpur,Gajapati (Paralakhemundi)",
    "Punjab": "Ludhiana,Amritsar,Jalandhar,Patiala,Bathinda,Mohali,Hoshiarpur,Pathankot,Moga,Batala,Abohar,Malerkotla,Khanna,Phagwara,Muktsar,Barnala,Rajpura,Firozpur,Kapurthala,Sangrur,Faridkot,Fazilka,Gurdaspur,Mansa,Nawanshahr,Rupnagar,Tarn Taran,Fatehgarh Sahib,Mandi Gobindgarh,Zirakpur,Dera Bassi",
    "Rajasthan": "Jaipur,Jodhpur,Kota,Bikaner,Ajmer,Udaipur,Bhilwara,Alwar,Bharatpur,Sikar,Pali,Sri Ganganagar,Tonk,Kishangarh,Beawar,Hanumangarh,Dhaulpur,Gangapur City,Sawai Madhopur,Churu,Jhunjhunu,Baran,Barmer,Bundi,Chittorgarh,Dausa,Dungarpur,Banswara,Jaisalmer,Jalore,Jhalawar,Karauli,Nagaur,Pratapgarh,Rajsamand,Sirohi,Neemrana,Bhiwadi,Behror,Abu Road",
    "Sikkim": "Gangtok,Namchi,Gyalshing,Mangan,Rangpo,Singtam,Jorethang,Pakyong,Soreng",
    "Tamil Nadu": "Chennai,Coimbatore,Madurai,Tiruchirappalli,Salem,Tirunelveli,Tiruppur,Vellore,Erode,Thoothukudi,Dindigul,Thanjavur,Ranipet,Sivakasi,Karur,Udhagamandalam (Ooty),Hosur,Nagercoil,Kanchipuram,Kumbakonam,Cuddalore,Tiruvannamalai,Pollachi,Rajapalayam,Pudukkottai,Ambur,Nagapattinam,Namakkal,Krishnagiri,Dharmapuri,Villupuram,Ariyalur,Perambalur,Tiruvallur,Chengalpattu,Sriperumbudur,Oragadam,Ambattur,Guindy,Irungattukottai,Gummidipoondi,Kallakurichi,Tenkasi,Tirupathur,Mayiladuthurai,Virudhunagar,Ramanathapuram,Sivaganga,Theni,Tiruvarur",
    "Telangana": "Hyderabad,Secunderabad,Warangal,Nizamabad,Karimnagar,Khammam,Ramagundam,Mahbubnagar,Nalgonda,Adilabad,Suryapet,Miryalaguda,Siddipet,Mancherial,Jagtial,Kamareddy,Sangareddy,Medak,Vikarabad,Wanaparthy,Nagarkurnool,Gadwal,Bhongir,Jangaon,Mahabubabad,Kothagudem,Bhadrachalam,Nirmal,Peddapalli,Sircilla,Medchal,Shamshabad,Patancheru,Gachibowli,HITEC City,Uppal,Kukatpally,Shadnagar",
    "Tripura": "Agartala,Udaipur (Tripura),Dharmanagar,Kailashahar,Belonia,Ambassa,Khowai,Teliamura,Sabroom,Bishalgarh",
    "Uttar Pradesh": "Lucknow,Kanpur,Noida,Greater Noida,Ghaziabad,Agra,Varanasi,Meerut,Prayagraj,Bareilly,Aligarh,Moradabad,Saharanpur,Gorakhpur,Firozabad,Jhansi,Muzaffarnagar,Mathura,Ayodhya,Rampur,Shahjahanpur,Farrukhabad,Mau,Hapur,Etawah,Mirzapur,Bulandshahr,Sambhal,Amroha,Hardoi,Fatehpur,Raebareli,Orai,Sitapur,Bahraich,Modinagar,Unnao,Jaunpur,Lakhimpur,Hathras,Banda,Pilibhit,Barabanki,Khurja,Gonda,Mainpuri,Lalitpur,Etah,Deoria,Badaun,Ghazipur,Sultanpur,Azamgarh,Bijnor,Basti,Ballia,Chandauli,Kannauj,Kasganj,Kaushambi,Kushinagar,Mahoba,Pratapgarh (UP),Shamli,Siddharthnagar,Sonbhadra,Amethi,Auraiya,Bhadohi,Chitrakoot,Hamirpur (UP),Jalaun,Kanpur Dehat,Maharajganj,Shravasti,Balrampur,Ambedkar Nagar,Sant Kabir Nagar",
    "Uttarakhand": "Dehradun,Haridwar,Roorkee,Haldwani,Rudrapur,Kashipur,Rishikesh,Pantnagar,Sitarganj,Nainital,Almora,Pithoragarh,Mussoorie,Kotdwar,Ramnagar,Pauri,Tehri,Uttarkashi,Chamoli (Gopeshwar),Rudraprayag,Bageshwar,Champawat,Selaqui,Sidcul Haridwar",
    "West Bengal": "Kolkata,Howrah,Durgapur,Asansol,Siliguri,Bardhaman,Malda,Baharampur,Habra,Kharagpur,Shantipur,Dankuni,Dhulian,Ranaghat,Haldia,Raiganj,Krishnanagar,Nabadwip,Medinipur,Jalpaiguri,Balurghat,Basirhat,Bankura,Chakdaha,Darjeeling,Alipurduar,Purulia,Jangipur,Bolpur,Cooch Behar,Barasat,Barrackpore,Kalyani,Salt Lake (Bidhannagar),New Town,Serampore,Uluberia,Tamluk,Suri",
    "Andaman and Nicobar Islands": "Port Blair,Car Nicobar,Mayabunder,Diglipur,Rangat,Havelock (Swaraj Dweep)",
    "Chandigarh": "Chandigarh",
    "Dadra and Nagar Haveli and Daman and Diu": "Silvassa,Daman,Diu,Naroli,Dadra,Masat,Khanvel,Amli,Dabhel,Kachigam",
    "Delhi": "New Delhi,Delhi,Okhla,Narela,Bawana,Mayapuri,Naraina,Wazirpur,Patparganj,Dwarka,Rohini,Pitampura,Janakpuri,Shahdara,Mundka,Kirti Nagar,Mangolpuri,Badli",
    "Jammu and Kashmir": "Srinagar,Jammu,Anantnag,Baramulla,Udhampur,Kathua,Sopore,Pulwama,Kupwara,Rajouri,Poonch,Doda,Kishtwar,Ramban,Reasi,Samba,Ganderbal,Budgam,Bandipora,Shopian,Kulgam",
    "Ladakh": "Leh,Kargil",
    "Lakshadweep": "Kavaratti,Agatti,Amini,Andrott,Minicoy",
    "Puducherry": "Puducherry,Karaikal,Mahe,Yanam"
  };
  // common other spellings -> the name used here
  var ALIAS = {
    "bangalore": "Bengaluru", "banglore": "Bengaluru", "bengalore": "Bengaluru", "bengaluru": "Bengaluru", "baroda": "Vadodara", "vadodra": "Vadodara", "bombay": "Mumbai",
    "hyderbad": "Hyderabad", "hydrabad": "Hyderabad", "gurgaon": "Gurugram", "calcutta": "Kolkata", "madras": "Chennai", "poona": "Pune", "cochin": "Kochi",
    "trivandrum": "Thiruvananthapuram", "mysore": "Mysuru", "mangalore": "Mangaluru", "hubli": "Hubballi", "belgaum": "Belagavi", "gulbarga": "Kalaburagi", "bellary": "Ballari",
    "vizag": "Visakhapatnam", "allahabad": "Prayagraj", "faizabad": "Ayodhya", "trichy": "Tiruchirappalli", "ooty": "Udhagamandalam (Ooty)", "pondicherry": "Puducherry",
    "aurangabad": "Aurangabad (Chhatrapati Sambhajinagar)", "ahmadabad": "Ahmedabad", "amdavad": "Ahmedabad", "surat city": "Surat", "bhubneshwar": "Bhubaneswar", "noida sector": "Noida"
  };
  var STATE_ALIAS = { "orissa": "Odisha", "pondicherry": "Puducherry", "uttaranchal": "Uttarakhand", "nct of delhi": "Delhi", "new delhi": "Delhi", "j&k": "Jammu and Kashmir",
    "hyderabad": "Telangana", "bangalore": "Karnataka", "bengaluru": "Karnataka", "mumbai": "Maharashtra", "chennai": "Tamil Nadu", "kolkata": "West Bengal", "up": "Uttar Pradesh", "mp": "Madhya Pradesh",
    "daman": "Dadra and Nagar Haveli and Daman and Diu", "silvassa": "Dadra and Nagar Haveli and Daman and Diu", "dnh": "Dadra and Nagar Haveli and Daman and Diu" };
  var CITIES = {}; Object.keys(C).forEach(function (s) { CITIES[s] = C[s].split(",").map(function (x) { return x.trim(); }).filter(Boolean).sort(function (a, b) { return a.localeCompare(b); }); });
  var STATES = Object.keys(CITIES).sort(function (a, b) { return a.localeCompare(b); });

  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function tc(v) { return String(v || "").trim().replace(/\s+/g, " ").replace(/(^|[\s\-\/(])([a-z])/g, function (m, a, b) { return a + b.toUpperCase(); }); }
  function normState(v) {
    var k = String(v || "").trim().toLowerCase(); if (!k) return "";
    if (STATE_ALIAS[k]) return STATE_ALIAS[k];
    return STATES.filter(function (s) { return s.toLowerCase() === k; })[0] || tc(v);
  }
  // the city as spelt in the list (any state), or Title Case
  function normCity(v, state) {
    var k = String(v || "").trim().toLowerCase(); if (!k) return "";
    if (ALIAS[k]) return ALIAS[k];
    var pool = state && CITIES[state] ? CITIES[state] : [].concat.apply([], STATES.map(function (s) { return CITIES[s]; }));
    return pool.filter(function (c) { return c.toLowerCase() === k; })[0] || tc(v);
  }
  function stateOfCity(city) { var c = normCity(city); return STATES.filter(function (s) { return CITIES[s].indexOf(c) >= 0; })[0] || ""; }
  function allCities() { var o = {}; STATES.forEach(function (s) { CITIES[s].forEach(function (c) { o[c] = 1; }); }); return Object.keys(o).sort(); }

  /* State -> City dropdowns on a form.
     opts: { state: element (input or select), city: element, country: element (optional),
             extra: function (state) -> [cities added before], addCity: function (state, city) -> Promise (save it) }
     The two fields become <select>s (same id), city options follow the chosen state.
     Outside India the fields stay free text. */
  var OTHER = "__othercity__";
  function wire(opts) {
    var st = opts.state, ct = opts.city, co = opts.country;
    if (!st || !ct) return;
    var mk = function (el, cls) {
      var s = document.createElement("select"); s.id = el.id; s.className = el.className + " " + cls; if (el.name) s.name = el.name;
      if (el.required) s.required = true; s.dataset.placeSel = "1"; return s;
    };
    var txtS = st, txtC = ct, selS = st.tagName === "SELECT" ? st : mk(st, "place-state"), selC = ct.tagName === "SELECT" ? ct : mk(ct, "place-city");
    var curS = normState(st.value), curC = ct.value ? normCity(ct.value, curS) : "";
    if (!curS && curC) curS = stateOfCity(curC);
    function india() { return !co || !co.value || /^\s*india\s*$/i.test(co.value); }
    function fillState() {
      var list = STATES.slice(); if (curS && list.indexOf(curS) < 0) list.unshift(curS);
      selS.innerHTML = '<option value="">Select state…</option>' + list.map(function (s) { return '<option value="' + esc(s) + '">' + esc(s) + "</option>"; }).join("");
      selS.value = curS || "";
    }
    function fillCity() {
      var s = selS.value, list = (CITIES[s] || []).concat(opts.extra ? opts.extra(s) || [] : []);
      var seen = {}; list = list.filter(function (c) { var k = c.toLowerCase(); if (seen[k]) return false; seen[k] = 1; return true; }).sort(function (a, b) { return a.localeCompare(b); });
      if (curC && list.indexOf(curC) < 0) list.unshift(curC);
      selC.innerHTML = '<option value="">' + (s ? "Select city…" : "Select the state first") + "</option>" + list.map(function (c) { return '<option value="' + esc(c) + '">' + esc(c) + "</option>"; }).join("") +
        (s ? '<option value="' + OTHER + '">＋ Other city (not in the list)…</option>' : "");
      selC.value = curC || ""; selC.disabled = !s;
    }
    function swap(useSel) {
      var a = useSel ? [txtS, selS] : [selS, txtS], b = useSel ? [txtC, selC] : [selC, txtC];
      if (a[0].parentNode && a[0] !== a[1]) { a[1].value = a[0].value; a[0].parentNode.replaceChild(a[1], a[0]); }
      if (b[0].parentNode && b[0] !== b[1]) { b[1].value = b[0].value; b[0].parentNode.replaceChild(b[1], b[0]); }
      if (useSel) { fillState(); fillCity(); }
    }
    selS.addEventListener("change", function () { curS = selS.value; if (curC && (CITIES[curS] || []).indexOf(curC) < 0 && !(opts.extra && (opts.extra(curS) || []).indexOf(curC) >= 0)) curC = ""; fillCity(); });
    selC.addEventListener("change", function () {
      if (selC.value !== OTHER) { curC = selC.value; return; }
      selC.value = curC || "";
      var n = window.prompt("City in " + selS.value + " (not in the list):", "");
      if (!n || !n.trim()) return;
      var name = normCity(n, selS.value);
      var done = function () { curC = name; fillCity(); selC.value = name; selC.dispatchEvent(new Event("input", { bubbles: true })); };
      if (opts.addCity) Promise.resolve(opts.addCity(selS.value, name)).then(done, function (e) { done(); if (g.MH) MH.toast(MH.msg(e), true); });
      else done();
    });
    if (co) co.addEventListener("input", function () { swap(india()); });
    if (co) co.addEventListener("change", function () { swap(india()); });
    // the list in the datalist (if any) is no longer needed
    if (st.getAttribute("list")) st.removeAttribute("list");
    swap(india());
  }

  /* small State + City picker on top of everything (used inside another popup).
     ask({ title, state, city, extra, addCity }) -> Promise<{state, city} | null> */
  function ask(o) {
    o = o || {};
    return new Promise(function (resolve) {
      var ov = document.createElement("div"); ov.className = "place-ask";
      ov.style.cssText = "position:fixed;inset:0;background:rgba(15,23,42,.45);z-index:10050;display:flex;align-items:center;justify-content:center;padding:16px";
      ov.innerHTML = '<div style="background:#fff;border-radius:12px;max-width:420px;width:100%;padding:18px 20px;box-shadow:0 20px 50px rgba(0,0,0,.25);font:inherit">' +
        '<h3 style="margin:0 0 4px">' + esc(o.title || "Location") + '</h3><div style="color:#64748b;font-size:13px;margin-bottom:12px">Pick the state, then the city from the list.</div>' +
        '<label for="pa-state" style="display:block;font-weight:600;margin:6px 0 4px">State <span style="color:#dc2626">*</span></label><input id="pa-state" style="width:100%;padding:8px;box-sizing:border-box">' +
        '<label for="pa-city" style="display:block;font-weight:600;margin:10px 0 4px">City <span style="color:#dc2626">*</span></label><input id="pa-city" style="width:100%;padding:8px;box-sizing:border-box">' +
        '<div id="pa-err" style="color:#dc2626;min-height:18px;margin-top:8px;font-size:13px"></div>' +
        '<div style="display:flex;justify-content:flex-end;gap:8px;margin-top:6px"><button type="button" class="btn" id="pa-no">Cancel</button><button type="button" class="btn pri" id="pa-ok">OK</button></div></div>';
      document.body.appendChild(ov);
      var q = function (id) { return ov.querySelector("#" + id); };
      q("pa-state").value = o.state || ""; q("pa-city").value = o.city || "";
      wire({ state: q("pa-state"), city: q("pa-city"), extra: o.extra, addCity: o.addCity });
      var end = function (v) { ov.remove(); resolve(v); };
      q("pa-no").onclick = function () { end(null); };
      q("pa-ok").onclick = function () {
        var st = q("pa-state").value, ct = q("pa-city").value;
        if (!st) { q("pa-err").textContent = "Choose the state."; return; }
        if (!ct || ct === OTHER) { q("pa-err").textContent = "Choose the city."; return; }
        end({ state: st, city: ct });
      };
      setTimeout(function () { q("pa-state").focus(); }, 0);
    });
  }

  g.MHPlaces = { ask: ask, STATES: STATES, CITIES: CITIES, normState: normState, normCity: normCity, stateOfCity: stateOfCity, allCities: allCities, wire: wire, OTHER: OTHER };
})(window);
