// Facts για το πώς λειτουργούσε η Ρώμη, για την αναμονή του πάνελ. Η ίδια λίστα, με την ίδια σειρά, είναι στο
// docs/superpowers/specs/2026-12-01-rome-facts.md· κάθε fact ελέγχθηκε στο αρχαίο κείμενο και σε δεύτερη πηγή.
export const FACTS: readonly string[] = [
  // Καθημερινή ζωή και φαγητό
  "Στις ρωμαϊκές πολυκατοικίες (insulae) οι φτωχοί έμεναν ψηλά, κάτω από τα κεραμίδια. Όταν έπιανε φωτιά από κάτω, ο ένοικος της σοφίτας ήταν ο τελευταίος που το μάθαινε και ο τελευταίος που καιγόταν. — Γιουβενάλης, Σάτιρα 3.197–202",
  "Το garum, η σάλτσα ψαριού της ρωμαϊκής κουζίνας, γινόταν από εντόσθια ψαριών που άφηναν να σαπίσουν μέσα σε αλάτι. Κι όμως, κατά τον Πλίνιο, το καλύτερο garum ήταν τόσο ακριβό που σχεδόν κανένα υγρό εκτός από τα αρώματα δεν είχε μεγαλύτερη τιμή. — Πλίνιος, Φυσική Ιστορία 31.93–94",
  "Το πρώτο δημόσιο ηλιακό ρολόι της Ρώμης, κατά τον Βάρρωνα, ήρθε ως λάφυρο από την Κατάνη το 263 π.Χ. Ήταν φτιαγμένο για άλλο γεωγραφικό πλάτος, κι όμως οι Ρωμαίοι το ακολουθούσαν 99 χρόνια. — Πλίνιος, Φυσική Ιστορία 7.213–214",
  "Η ρωμαϊκή ώρα δεν είχε σταθερή διάρκεια: η μέρα χωριζόταν πάντα σε 12 ώρες από την ανατολή ως τη δύση. Στη Ρώμη αυτό σημαίνει, με σύγχρονο υπολογισμό, περίπου 75 λεπτά το καλοκαίρι και 45 τον χειμώνα. — Βιτρούβιος, Περί αρχιτεκτονικής 9.7–8 (για τις εποχικές ώρες)",
  "Στο Ηράκλειο (Herculaneum) βρέθηκε απανθρακωμένο καρβέλι με σφραγίδα: «του Κέλερα, δούλου του Κόιντου Γράνιου Βήρου». Το ψωμί σφραγιζόταν, πιθανότατα για να ξεχωρίζει ποιος το έψησε ή σε ποιον ανήκε. — καρβέλι του Ηρακλείου, 79 μ.Χ.",
  "Στις δημόσιες τουαλέτες κάθονταν δίπλα δίπλα σε κοινό πάγκο, χωρίς χωρίσματα. Για καθάρισμα υπήρχε σφουγγάρι σε ραβδί, που κατά τον Σενέκα ήταν «για να καθαρίζονται τα απόκρυφα». — Σενέκας, Επιστολές 70.20 (το σφουγγάρι)· αποχωρητήρια της Όστιας (η διάταξη)",
  "Ο Βεσπασιανός έβαλε φόρο στα ούρα, που οι γναφείς μάζευαν για να πλένουν ρούχα. Όταν ο γιος του ο Τίτος διαμαρτυρήθηκε, του έβαλε στη μύτη ένα νόμισμα από τον φόρο και ρώτησε αν μυρίζει. «Όχι», είπε ο Τίτος. «Κι όμως είναι από τα ούρα.» — Σουητώνιος, Βεσπασιανός 23.3",

  // Χρήμα και τιμές
  "Το 301 μ.Χ. ο Διοκλητιανός όρισε ανώτατες τιμές για πάνω από χίλια προϊόντα και μισθούς, με ποινή θανάτου για όποιον τις παραβίαζε. Κατά τον Λακτάντιο, τα εμπορεύματα εξαφανίστηκαν από την αγορά. — Λακτάντιος, Περί των θανάτων των διωκτών 7.6–7",
  "Ο λεγεωνάριος επί Αυγούστου έπαιρνε 10 άσσια τη μέρα, περίπου 225 δηνάρια τον χρόνο. Οι στασιαστές του 14 μ.Χ. παραπονιούνταν ότι «σώμα και ψυχή αποτιμώνται δέκα άσσια». — Τάκιτος, Χρονικά 1.17",
  "Από τον μισθό του στρατιώτη κρατούσαν χρήματα για τροφή, σανό, μπότες και το γλέντι των Σατουρναλίων στο στρατόπεδο. Το δείχνει μια μισθοδοσία του 81 μ.Χ. σε πάπυρο από την Αίγυπτο. — P. Gen. Lat. 1",
  "Για το εφάπαξ ποσό που έπαιρναν οι βετεράνοι στην απόλυση (praemia), ο Αύγουστος έφτιαξε το 6 μ.Χ. ειδικό ταμείο (aerarium militare). Το γέμιζε με νέο φόρο 5% στις κληρονομιές· κατά τον Τάκιτο στηριζόταν και στον φόρο 1% στις πωλήσεις, που είχε μπει μετά τους εμφυλίους. — Κάσσιος Δίων 55.25· Τάκιτος, Χρονικά 1.78",
  "Η πορφύρα έβγαινε από έναν αδένα θαλάσσιων σαλιγκαριών (murex). Στο διάταγμα του Διοκλητιανού μια λίβρα μετάξι βαμμένο πορφύρα κόστιζε 150.000 δηνάρια, ενώ μια λίβρα χρυσός 72.000. — Πλίνιος, Φυσική Ιστορία 9.125–138· Διάταγμα των τιμών",
  "Ο νόμος του Όππιου (215 π.Χ.) απαγόρευε στις γυναίκες να έχουν πάνω από μισή ουγκιά χρυσό. Όταν συζητήθηκε η κατάργησή του το 195 π.Χ., οι γυναίκες πολιόρκησαν τα σπίτια των δημάρχων που ήθελαν να την εμποδίσουν, και ο νόμος καταργήθηκε. — Λίβιος 34.1–8",
  "Ο χρυσός solidus του Κωνσταντίνου κοβόταν 72 από κάθε ρωμαϊκή λίβρα χρυσού. Κράτησε το βάρος και την καθαρότητά του περίπου 700 χρόνια, ως τον 11ο αιώνα. — Θεοδοσιανός Κώδικας 12.6.13 (367 μ.Χ.)",

  // Νόμος και πολίτες
  "Οι Δώδεκα Δέλτοι άρχιζαν με την κλήτευση: αν σε καλούσαν στο δικαστήριο, έπρεπε να πας. Αν αρνιόσουν, ο αντίδικος φώναζε μάρτυρες και σε έπαιρνε με τη βία. — Δώδεκα Δέλτοι, Πίνακας Ι.1",
  "Τα παιδιά μάθαιναν τους Δώδεκα Δέλτους απέξω, «σαν υποχρεωτικό τραγούδι». Ο Κικέρων παραπονιέται ότι στην εποχή του δεν τους μάθαινε πια κανείς. — Κικέρων, Περί νόμων 2.59",
  "Ο πατέρας είχε νόμιμη εξουσία και στους ενήλικους γιους του, ακόμη κι αν κατείχαν τα ανώτατα αξιώματα. Όσο ζούσε, ό,τι αποκτούσε ο γιος ανήκε νομικά στον πατέρα· από τον Αύγουστο εξαιρούνταν ό,τι κέρδιζε ως στρατιώτης. — Γάιος, Εισηγήσεις 1.55· 2.87· Διονύσιος Αλικαρνασσεύς 2.26.4",
  "Ο δούλος που ελευθέρωνε ένας Ρωμαίος πολίτης γινόταν συνήθως κι αυτός πολίτης. Ο Αύγουστος περιόρισε με νόμο πόσους μπορούσε να ελευθερώσει κανείς με τη διαθήκη του: το πολύ 100, όσους δούλους κι αν είχε. — Γάιος, Εισηγήσεις 1.42–43",
  "Ένας Ρωμαίος πολίτης μπορούσε να ζητήσει να τον δικάσει ο αυτοκράτορας. Έτσι ο Απόστολος Παύλος, κατηγορούμενος στην Καισάρεια, είπε «Καίσαρα επικαλούμαι» και στάλθηκε στη Ρώμη. — Πράξεις των Αποστόλων 25.10–12",
  "Το 212 μ.Χ. ο Καρακάλλας έδωσε ρωμαϊκή υπηκοότητα σχεδόν σε όλους τους ελεύθερους της αυτοκρατορίας. Ο Δίων γράφει ότι ο πραγματικός λόγος ήταν να αυξηθούν τα έσοδα, γιατί οι μη πολίτες δεν πλήρωναν τους περισσότερους από αυτούς τους φόρους, όπως τον φόρο στις κληρονομιές, που ο ίδιος ανέβασε από 5% σε 10%. — Κάσσιος Δίων 78.9.4–5",

  // Διοίκηση
  "Το κρατικό ταχυδρομείο (cursus publicus) είχε σταθμούς με ζώα και οχήματα στους δρόμους, και για να το χρησιμοποιήσεις χρειαζόσουν άδεια (diploma). Ο Πλίνιος γράφει στον Τραϊανό ότι έδωσε μία στη γυναίκα του χωρίς να ρωτήσει πρώτα. — Πλίνιος ο Νεότερος, Επιστολές 10.120–121",
  "Μετά από μεγάλη φωτιά στη Νικομήδεια, ο Πλίνιος ζήτησε από τον Τραϊανό να φτιάξει πυροσβεστική ομάδα 150 ανδρών. Ο Τραϊανός αρνήθηκε, γιατί τέτοιες ομάδες γίνονταν πολιτικές λέσχες. — Πλίνιος ο Νεότερος, Επιστολές 10.33–34",
  "Ο Αύγουστος οργάνωσε στη Ρώμη επτά κοόρτεις νυχτοφυλάκων-πυροσβεστών (vigiles), καθεμία υπεύθυνη για δύο από τις 14 περιοχές της πόλης. — Πανδέκτης 1.15.3· Κάσσιος Δίων 55.26",
  "Ο Φροντίνος, επόπτης των υδραγωγείων της Ρώμης το 97 μ.Χ., ανακάλυψε ότι οι aquarii (οι εργάτες της υπηρεσίας νερού) έκαναν κρυφές συνδέσεις στους δημόσιους αγωγούς και πουλούσαν νερό σε ιδιώτες. — Φροντίνος, Περί υδραγωγείων 75–76· 114–115",
  "Στη ρωμαϊκή Αίγυπτο η απογραφή γινόταν σπίτι σπίτι κάθε 14 χρόνια. Σώζονται εκατοντάδες δηλώσεις νοικοκυριών σε παπύρους, με ονόματα, ηλικίες και ενοίκους. — δηλώσεις απογραφής («κατ’ οικίαν απογραφαί»)",

  // Στρατός
  "Ο νεοσύλλεκτος έπρεπε να περπατά 20 ρωμαϊκά μίλια (περίπου 30 χλμ.) σε πέντε καλοκαιρινές ώρες με κανονικό βήμα, και 24 με γρήγορο. — Βεγέτιος, Επιτομή στρατιωτικής τέχνης 1.9",
  "Σε εχθρικό έδαφος ο στρατός έστηνε κάθε βράδυ οχυρωμένο στρατόπεδο με τάφρο και πρόχωμα, με τις σκηνές πάντα στην ίδια διάταξη, ώστε ο καθένας να ξέρει πού πάει. — Πολύβιος 6.27–32, 6.41· Ιώσηπος, Ιουδαϊκός πόλεμος 3.76–92",
  "Οι νυχτερινές σκοπιές ελέγχονταν με ξύλινες πινακίδες: ο επιθεωρητής μάζευε μία από κάθε σκοπό. Αν έλειπε κάποια, ήξεραν ποιος είχε αποκοιμηθεί. — Πολύβιος 6.35–36",
  "Η δεκάτωση ήταν προβλεπόμενη αλλά σπάνια ποινή: όταν ολόκληρη μονάδα εγκατέλειπε τη θέση της, ένας στους δέκα κληρωνόταν και τον σκότωναν με ρόπαλα και πέτρες οι ίδιοι οι σύντροφοί του. — Πολύβιος 6.37–38",
  "Οι βοηθητικοί στρατιώτες, που δεν ήταν πολίτες, έπαιρναν ρωμαϊκή υπηκοότητα μετά από 25 χρόνια υπηρεσίας. Το αποδείκνυαν με ένα χάλκινο δίπτυχο, το «στρατιωτικό δίπλωμα». — στρατιωτικά διπλώματα (CIL XVI)",

  // Τεχνική
  "Το ρωμαϊκό σκυρόδεμα με ηφαιστειακή στάχτη από την περιοχή των Ποτιόλων (pozzolana) έπηζε ακόμα και μέσα στη θάλασσα. Έτσι έχτιζαν λιμάνια. — Βιτρούβιος 2.6.1· Πλίνιος, Φυσική Ιστορία 35.166",
  "Για να βρουν την κλίση των υδραγωγείων χρησιμοποιούσαν τον «χωροβάτη»: έναν πάγκο 20 ποδών με νήματα της στάθμης, και αυλάκι με νερό για αλφάδι όταν φυσούσε. — Βιτρούβιος 8.5",
  "Ο Βιτρούβιος συμβούλευε πήλινους σωλήνες αντί για μολυβένιους, γιατί το νερό από μόλυβδο βλάπτει το σώμα. Παράδειγμα έδινε τη χλωμάδα των εργατών που δούλευαν τον μόλυβδο. — Βιτρούβιος 8.6.10–11",
  "Οι Ρωμαίοι σήκωναν βαριές πέτρες με γερανούς που τους κινούσαν άνθρωποι περπατώντας μέσα σε μεγάλο τροχό. — Βιτρούβιος 10.2.5–7· ανάγλυφο του τάφου των Haterii",

  // Θρησκεία, ημερολόγιο, γιορτές
  "Το 46 π.Χ., για να διορθώσει το ημερολόγιο, ο Καίσαρας έκανε μια χρονιά 445 ημερών. — Κηνσωρίνος, Περί γενέθλιας ημέρας 20.8",
  "Μετά τον Καίσαρα οι ιερείς έβαζαν δίσεκτο κάθε τρία χρόνια αντί για τέσσερα, γιατί μετρούσαν και το πρώτο έτος. Ο Αύγουστος το διόρθωσε σταματώντας τα δίσεκτα για 12 χρόνια. — Μακρόβιος, Κρονάλια 1.14.13–15",
  "Στα Σατουρνάλια οι δούλοι έτρωγαν πρώτοι, σαν να ήταν αυτοί οι αφέντες. Ο Πλίνιος ο Νεότερος κλεινόταν σε απομονωμένο δωμάτιο, για να μην ενοχλεί τη γιορτή του σπιτιού του και να μην ενοχλείται. — Μακρόβιος, Κρονάλια 1.24.22–23· Πλίνιος, Επιστολές 2.17.24",
  "Πριν από μάχες συμβουλεύονταν τις ιερές κότες: αν έτρωγαν με όρεξη, ήταν καλό σημάδι. Το 249 π.Χ. ο Πόπλιος Κλαύδιος Πούλχερ τις πέταξε στη θάλασσα («ας πιουν, αφού δεν θέλουν να φάνε») και έχασε τη ναυμαχία στα Δρέπανα. — Κικέρων, Περί της φύσεως των θεών 2.7",
  "Οι Εστιάδες υπηρετούσαν 30 χρόνια: δέκα μάθαιναν, δέκα τελούσαν τις τελετές, δέκα δίδασκαν τις νεότερες. Μια Εστιάδα που παραβίαζε την αγνότητα θαβόταν ζωντανή. — Πλούταρχος, Νουμάς 10",
  "Στο Bath της Βρετανίας βρέθηκαν περίπου 130 μολυβένιες πινακίδες με κατάρες προς τη θεά Σούλη (Σούλη Μινέρβα). Σχεδόν όλες ζητούν τιμωρία για κάποια κλοπή· όπου γράφεται τι κλάπηκε, το πιο συχνό είναι ρούχα, πιθανότατα από τα λουτρά. — πινακίδες κατάρας του Bath (Tabulae Sulis)",

  // Ανατολική Ρωμαϊκή Αυτοκρατορία (Βυζάντιο)
  "Γύρω στο 552–554 μοναχοί έφεραν κρυφά αυγά μεταξοσκώληκα στην Κωνσταντινούπολη, και η αυτοκρατορία άρχισε να φτιάχνει δικό της μετάξι. — Προκόπιος, Υπέρ των πολέμων 8.17",
  "Το υγρό πυρ το έφερε στην Κωνσταντινούπολη γύρω στο 672 ο Καλλίνικος, αρχιτέκτονας από την Ηλιούπολη της Συρίας. Η συνταγή ήταν κρατικό μυστικό, και χάθηκε. — Θεοφάνης, Χρονογραφία, έτος κόσμου 6165· Κωνσταντίνος Ζ΄, De administrando imperio 13",
  "Ο σεισμός του 447 γκρέμισε μεγάλα τμήματα των Θεοδοσιανών Τειχών, μαζί και 57 πύργους. Ξαναχτίστηκαν σε λιγότερο από δύο μήνες, όσο πλησίαζε ο Αττίλας. Το γράφουν δύο επιγραφές πάνω στο ίδιο το τείχος, μία λατινική και μία ελληνική («σε εξήντα μέρες»). — επιγραφές της πύλης του Ρησίου (Mevlevihane Kapı)",
  "Στη Στάση του Νίκα (532) οι Πράσινοι και οι Βένετοι του Ιπποδρόμου ενώθηκαν εναντίον του Ιουστινιανού. Κατά τον Προκόπιο, σκοτώθηκαν πάνω από 30.000 άνθρωποι μέσα στον Ιππόδρομο. — Προκόπιος, Υπέρ των πολέμων 1.24.54",
  "Για τον Πανδέκτη του Ιουστινιανού οι νομικοί διάβασαν σχεδόν 2.000 βιβλία, με πάνω από 3 εκατομμύρια στίχους, και τα συμπύκνωσαν σε περίπου 150.000 στίχους μέσα σε τρία χρόνια. — Διάταγμα «Tanta» 1, 12",

  // Μύθοι που δεν ισχύουν
  "Το vomitorium δεν ήταν δωμάτιο για εμετό: ήταν ο διάδρομος από τον οποίο «ξερνιόταν» το πλήθος έξω από το αμφιθέατρο. — Μακρόβιος, Κρονάλια 6.4.3",
  "Η φράση στον Γιουβενάλη είναι «verso pollice», «με γυρισμένο αντίχειρα», και δεν λέει προς τα πού. Την εικόνα με τον αντίχειρα κάτω τη διέδωσε ο πίνακας του Ζερόμ «Pollice Verso» (1872). — Γιουβενάλης, Σάτιρα 3.36–37",
  "Ο Νέρωνας δεν έπαιζε βιολί όσο καιγόταν η Ρώμη το 64: βιολί δεν υπήρχε, και ο ίδιος ήταν στο Άντιο όταν ξέσπασε η φωτιά. Ο Τάκιτος αναφέρει μόνο μια φήμη ότι τραγούδησε για την άλωση της Τροίας. — Τάκιτος, Χρονικά 15.39",
  "Ο Ιούλιος Καίσαρας σχεδόν σίγουρα δεν γεννήθηκε με καισαρική. Τότε η επέμβαση γινόταν μόνο σε νεκρή ή ετοιμοθάνατη μητέρα, ενώ η μητέρα του, η Αυρηλία, ζούσε ακόμη όταν εκείνος πολεμούσε στη Γαλατία· πέθανε λίγο πριν από την κόρη του Ιουλία, το 54 π.Χ. — Σουητώνιος, Ιούλιος Καίσαρας 26.1· Πανδέκτης 11.8.2",
  "Οι «Βυζαντινοί» αποκαλούσαν τον εαυτό τους Ρωμαίους ως το τέλος, το 1453. Τον όρο «Βυζαντινός» για την αυτοκρατορία τον έβαλε σε χρήση ο Γερμανός λόγιος Ιερώνυμος Βολφ το 1557· έγινε ο κύριος όρος μόλις τον 19ο αιώνα. — π.χ. Κωνσταντίνος Ζ΄ Πορφυρογέννητος, De administrando imperio (10ος αι.)",
]

/** Τα ίδια 50 στα αγγλικά, με την ίδια σειρά (docs/superpowers/specs/2026-12-02-rome-facts-en.md): πιστή μετάφραση. */
export const FACTS_EN: readonly string[] = [
  // Daily life and food
  "In Roman apartment blocks (insulae) the poor lived high up, under the roof tiles. When a fire broke out below, the tenant of the attic was the last to find out and the last to burn. — Juvenal, Satires 3.197–202",
  "Garum, the fish sauce of Roman cooking, was made from fish guts left to rot in salt. And yet, according to Pliny, the best garum was so expensive that almost no liquid except perfumes fetched a higher price. — Pliny, Natural History 31.93–94",
  "Rome’s first public sundial, according to Varro, came as booty from Catana in 263 BC. It was made for a different latitude, yet the Romans followed it for 99 years. — Pliny, Natural History 7.213–214",
  "The Roman hour had no fixed length: the day was always divided into 12 hours from sunrise to sunset. In Rome that means, by modern calculation, about 75 minutes in summer and 45 in winter. — Vitruvius, On Architecture 9.7–8 (on seasonal hours)",
  "At Herculaneum a carbonised loaf was found with a stamp: “of Celer, slave of Quintus Granius Verus”. Bread was stamped, most likely to show who baked it or whom it belonged to. — the Herculaneum loaf, AD 79",
  "In public latrines people sat side by side on a shared bench, with no partitions. For cleaning there was a sponge on a stick, which according to Seneca was “for cleaning the private parts”. — Seneca, Letters 70.20 (the sponge); the latrines of Ostia (the layout)",
  "Vespasian put a tax on urine, which fullers collected to wash clothes. When his son Titus complained, Vespasian held a coin from the tax to his nose and asked whether it smelled. “No,” said Titus. “And yet it comes from urine.” — Suetonius, Vespasian 23.3",
  // Money and prices
  "In AD 301 Diocletian set maximum prices for more than a thousand goods and wages, with the death penalty for anyone who broke them. According to Lactantius, goods disappeared from the market. — Lactantius, On the Deaths of the Persecutors 7.6–7",
  "Under Augustus a legionary was paid 10 asses a day, about 225 denarii a year. The mutineers of AD 14 complained that “body and soul are valued at ten asses”. — Tacitus, Annals 1.17",
  "Money was deducted from a soldier’s pay for food, hay, boots and the Saturnalia feast in the camp. A pay record of AD 81 on papyrus from Egypt shows it. — P. Gen. Lat. 1",
  "For the lump sum that veterans received on discharge (praemia), Augustus set up a special treasury in AD 6 (aerarium militare). He filled it with a new 5% tax on inheritances; according to Tacitus it also relied on the 1% tax on sales, introduced after the civil wars. — Cassius Dio 55.25; Tacitus, Annals 1.78",
  "Purple dye came from a gland of sea snails (murex). In Diocletian’s edict a pound of purple-dyed silk cost 150,000 denarii, while a pound of gold cost 72,000. — Pliny, Natural History 9.125–138; Edict on Maximum Prices",
  "The Oppian Law (215 BC) forbade women to own more than half an ounce of gold. When its repeal was debated in 195 BC, women besieged the houses of the tribunes who wanted to block it, and the law was repealed. — Livy 34.1–8",
  "Constantine’s gold solidus was struck at 72 to each Roman pound of gold. It kept its weight and purity for about 700 years, until the 11th century. — Theodosian Code 12.6.13 (AD 367)",
  // Law and citizens
  "The Twelve Tables began with the summons: if you were called to court, you had to go. If you refused, your opponent called witnesses and took you there by force. — Twelve Tables, Table I.1",
  "Children learned the Twelve Tables by heart, “as a required song”. Cicero complains that in his day nobody learned them anymore. — Cicero, On the Laws 2.59",
  "A father had legal power even over his adult sons, even if they held the highest offices. As long as he lived, whatever a son acquired belonged legally to the father; from Augustus on, what a son earned as a soldier was exempt. — Gaius, Institutes 1.55; 2.87; Dionysius of Halicarnassus 2.26.4",
  "A slave freed by a Roman citizen usually became a citizen too. Augustus limited by law how many slaves one could free in a will: at most 100, however many slaves one had. — Gaius, Institutes 1.42–43",
  "A Roman citizen could ask to be tried by the emperor. So the Apostle Paul, accused at Caesarea, said “I appeal to Caesar” and was sent to Rome. — Acts of the Apostles 25.10–12",
  "In AD 212 Caracalla gave Roman citizenship to almost all free people in the empire. Dio writes that the real reason was to raise revenue, because non-citizens did not pay most of these taxes, such as the inheritance tax, which Caracalla himself raised from 5% to 10%. — Cassius Dio 78.9.4–5",
  // Administration
  "The state post (cursus publicus) had stations with animals and vehicles along the roads, and to use it you needed a permit (diploma). Pliny writes to Trajan that he gave one to his wife without asking first. — Pliny the Younger, Letters 10.120–121",
  "After a great fire in Nicomedia, Pliny asked Trajan to set up a fire brigade of 150 men. Trajan refused, because such groups turned into political clubs. — Pliny the Younger, Letters 10.33–34",
  "Augustus organised seven cohorts of night watchmen and firefighters (vigiles) in Rome, each responsible for two of the city’s 14 regions. — Digest 1.15.3; Cassius Dio 55.26",
  "Frontinus, overseer of Rome’s aqueducts in AD 97, discovered that the aquarii (the workers of the water service) made secret connections to the public pipes and sold water to private people. — Frontinus, On the Aqueducts of Rome 75–76; 114–115",
  "In Roman Egypt the census was taken house by house every 14 years. Hundreds of household declarations survive on papyri, with names, ages and tenants. — census declarations (“kat’ oikian apographai”)",
  // Army
  "A recruit had to march 20 Roman miles (about 30 km) in five summer hours at the regular pace, and 24 at the quick pace. — Vegetius, Epitome of Military Science 1.9",
  "In enemy territory the army built a fortified camp every evening, with a ditch and a rampart, and the tents always in the same layout, so that everyone knew where to go. — Polybius 6.27–32, 6.41; Josephus, The Jewish War 3.76–92",
  "Night watches were checked with wooden tablets: the inspector collected one from each sentry. If one was missing, they knew who had fallen asleep. — Polybius 6.35–36",
  "Decimation was a prescribed but rare punishment: when a whole unit abandoned its post, one man in ten was chosen by lot and beaten to death with clubs and stones by his own comrades. — Polybius 6.37–38",
  "Auxiliary soldiers, who were not citizens, received Roman citizenship after 25 years of service. They proved it with a bronze diptych, the “military diploma”. — military diplomas (CIL XVI)",
  // Engineering
  "Roman concrete made with volcanic ash from the area of Puteoli (pozzolana) set even under the sea. That is how they built harbours. — Vitruvius 2.6.1; Pliny, Natural History 35.166",
  "To find the slope of aqueducts they used the “chorobates”: a 20-foot bench with plumb lines, and a groove of water to level it when it was windy. — Vitruvius 8.5",
  "Vitruvius advised clay pipes instead of lead ones, because water from lead harms the body. As an example he gave the pallor of the workers who worked lead. — Vitruvius 8.6.10–11",
  "The Romans lifted heavy stones with cranes powered by men walking inside a large wheel. — Vitruvius 10.2.5–7; relief from the Tomb of the Haterii",
  // Religion, calendar, festivals
  "In 46 BC, to correct the calendar, Caesar made a year of 445 days. — Censorinus, On the Birthday 20.8",
  "After Caesar the priests added a leap day every three years instead of four, because they counted the first year too. Augustus fixed it by stopping leap years for 12 years. — Macrobius, Saturnalia 1.14.13–15",
  "At the Saturnalia slaves ate first, as if they were the masters. Pliny the Younger shut himself in a secluded room, so as not to disturb his household’s celebration and not to be disturbed. — Macrobius, Saturnalia 1.24.22–23; Pliny, Letters 2.17.24",
  "Before battles they consulted the sacred chickens: if they ate eagerly, it was a good sign. In 249 BC Publius Claudius Pulcher threw them into the sea (“let them drink, since they will not eat”) and lost the sea battle at Drepana. — Cicero, On the Nature of the Gods 2.7",
  "The Vestals served for 30 years: ten learning, ten performing the rites, ten teaching the younger ones. A Vestal who broke her vow of chastity was buried alive. — Plutarch, Numa 10",
  "At Bath in Britain about 130 lead tablets were found with curses addressed to the goddess Sulis (Sulis Minerva). Almost all ask for punishment for a theft; where they say what was stolen, it is most often clothing, probably taken at the baths. — the Bath curse tablets (Tabulae Sulis)",
  // Eastern Roman Empire (Byzantium)
  "Around 552–554 monks smuggled silkworm eggs into Constantinople, and the empire began to make its own silk. — Procopius, History of the Wars 8.17",
  "Greek fire was brought to Constantinople around 672 by Kallinikos, an architect from Heliopolis in Syria. The recipe was a state secret, and it was lost. — Theophanes, Chronicle, Annus Mundi 6165; Constantine VII, De administrando imperio 13",
  "The earthquake of 447 brought down large sections of the Theodosian Walls, including 57 towers. They were rebuilt in less than two months, as Attila was approaching. Two inscriptions on the wall itself record it, one in Latin and one in Greek (“in sixty days”). — inscriptions at the Gate of Rhegion (Mevlevihane Kapı)",
  "In the Nika riot (532) the Greens and the Blues of the Hippodrome united against Justinian. According to Procopius, more than 30,000 people were killed inside the Hippodrome. — Procopius, History of the Wars 1.24.54",
  "For Justinian’s Digest the jurists read almost 2,000 books, with more than 3 million lines, and condensed them into about 150,000 lines within three years. — Constitution “Tanta” 1, 12",
  // Myths that are not true
  "The vomitorium was not a room for vomiting: it was the passage through which the crowd “spewed out” of the amphitheatre. — Macrobius, Saturnalia 6.4.3",
  "The phrase in Juvenal is “verso pollice”, “with turned thumb”, and it does not say which way. The image of the thumb pointing down was spread by Gérôme’s painting “Pollice Verso” (1872). — Juvenal, Satires 3.36–37",
  "Nero did not play the fiddle while Rome burned in 64: the fiddle did not exist yet, and he was at Antium when the fire broke out. Tacitus reports only a rumour that he sang about the fall of Troy. — Tacitus, Annals 15.39",
  "Julius Caesar was almost certainly not born by caesarean section. At the time the operation was done only on a dead or dying mother, while his mother, Aurelia, was still alive when he was fighting in Gaul; she died shortly before his daughter Julia, in 54 BC. — Suetonius, Julius Caesar 26.1; Digest 11.8.2",
  "The “Byzantines” called themselves Romans until the end, in 1453. The term “Byzantine” for the empire was brought into use by the German scholar Hieronymus Wolf in 1557; it became the main term only in the 19th century. — e.g. Constantine VII Porphyrogennetos, De administrando imperio (10th century)",
]
