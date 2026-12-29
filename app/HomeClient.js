"use client";
import { useState, useEffect, useCallback, useRef, useMemo, memo } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import { supabase } from "@/lib/supabase";
import { rc, igdbImg, extractAccent } from "@/lib/game-utils";
import { pioneerGameIds, firstRaterOf } from "@/lib/pioneer";
import CommunityPanel, { PioneerBadge } from "./components/CommunityPanel";

// Loaded on demand, only when opened: keeps them out of the first page load.
const CommandPalette = dynamic(() => import("./components/CommandPalette"), { ssr: false });
const Onboarding = dynamic(() => import("./components/Onboarding"), { ssr: false });


const POPULAR_QUERIES = ["zelda","mario","elden ring","god of war","hades","cyberpunk","pokemon","sonic","final fantasy","resident evil"];
const PLATFORMS_FILTER = [
  "Tous",
  // Sony
  "PS5","PS4","PS3","PS2","PlayStation",
  // Microsoft
  "Xbox Series X","Xbox Series S","Xbox One","Xbox 360","Xbox",
  // Nintendo home
  "Nintendo Switch","Wii U","Wii","GameCube","Nintendo 64","Super Nintendo","NES",
  // Nintendo portables
  "Game Boy Advance","Game Boy Color","Game Boy","Nintendo DS","Nintendo 3DS","New Nintendo 3DS",
  // Sony portables
  "PSP","PS Vita",
  // PC / Cloud
  "PC","Steam Deck","Mac","Linux",
  // Mobile
  "iOS","Android",
  // Sega
  "Dreamcast","Sega Saturn","Sega Mega Drive","Sega Master System","Game Gear","Sega 32X",
  // Atari
  "Atari 2600","Atari 7800","Atari Jaguar","Atari Lynx",
  // Other
  "Neo Geo","TurboGrafx-16","3DO","Commodore 64","Amiga","Arcade",
];
const ALL_TAGS = ["Open World","RPG","Action","Aventure","Platformer","Roguelike","Souls-like","Simulation","Rétro","Difficile","Narratif","Multijoueur","Indie","Horreur","Sport","FPS","Puzzle"];

const gameSlug = (g) => "/game/" + g.id + "-" + (g.title || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

const STATUS_CONFIG = {
  wishlist:  { label: "Envie de jouer", icon: "+", color: "#b794f6" },
  playing:   { label: "En cours",       icon: "▶", color: "#6fa8ff" },
  completed: { label: "Terminé",        icon: "✓", color: "#5ad48f" },
  dropped:   { label: "Abandonné",      icon: "✕", color: "#ff6470" },
};

const RATING_LABELS = {
  1:"Nul", 2:"Mauvais", 3:"Médiocre", 4:"Décevant",
  5:"Correct", 6:"Bien", 7:"Très bien", 8:"Excellent",
  9:"Chef-d'œuvre", 10:"Parfait ✦",
};

const BANNED_WORDS = ["connard","connasse","salope","pute","fdp","fils de pute","enculé","enculer","niquer","nique","tg","ta gueule","batard","bâtard","merde","putain de","espèce de","ordure","bitch","asshole","motherfucker","fucker","cunt","whore","nigger","faggot","retard","idiot","imbecile","moron","crétin","abruti","con ","conne ","gros con"];
const REVIEW_EMOJIS = ["🔥","💯","😂","👏","😮","🎮"];

const BADGES_DEF = [
  { id:"first",      icon:"🎮", label:{ fr:"Première note",   en:"First rating",     de:"Erste Wertung",    es:"Primera nota",    pt:"Primeira nota"    }, cond:(r,_)=>Object.keys(r).length>=1 },
  { id:"critic",     icon:"✍️", label:{ fr:"Critique",        en:"Critic",           de:"Kritiker",         es:"Crítico",         pt:"Crítico"          }, cond:(r,_)=>Object.values(r).filter(x=>x.comment?.length>10).length>=3 },
  { id:"collector",  icon:"📚", label:{ fr:"Collectionneur",  en:"Collector",        de:"Sammler",          es:"Coleccionista",   pt:"Colecionador"     }, cond:(r,_)=>Object.keys(r).length>=10 },
  { id:"explorer",   icon:"🧭", label:{ fr:"Explorateur",     en:"Explorer",         de:"Entdecker",        es:"Explorador",      pt:"Explorador"       }, cond:(_,s)=>Object.keys(s).length>=5 },
  { id:"completed",  icon:"🏆", label:{ fr:"Complétionniste", en:"Completionist",    de:"Perfektionist",    es:"Completista",     pt:"Perfeccionista"   }, cond:(_,s)=>Object.values(s).filter(x=>x==="completed").length>=3 },
  { id:"devoted",    icon:"⭐", label:{ fr:"Passionné",       en:"Devoted",          de:"Passioniert",      es:"Apasionado",      pt:"Apaixonado"       }, cond:(r,_)=>Object.values(r).some(x=>x.rating===10) },
  { id:"prolific",   icon:"🔥", label:{ fr:"Prolifique",      en:"Prolific",         de:"Produktiv",        es:"Prolífico",       pt:"Prolífico"        }, cond:(r,_)=>Object.keys(r).length>=25 },
  { id:"wishlister", icon:"🔖", label:{ fr:"Chasseur",        en:"Hunter",           de:"Jäger",            es:"Cazador",         pt:"Caçador"          }, cond:(_,s)=>Object.values(s).filter(x=>x==="wishlist").length>=5 },
];

/* ── TRANSLATIONS ─────────────────────────────────────────── */
const TRANSLATIONS = {
  fr: {
    s_wishlist:"Envie de jouer", s_playing:"En cours", s_completed:"Terminé", s_dropped:"Abandonné",
    r1:"Nul", r2:"Mauvais", r3:"Médiocre", r4:"Décevant", r5:"Correct", r6:"Bien", r7:"Très bien", r8:"Excellent", r9:"Chef-d'œuvre", r10:"Parfait ✦",
    all:"Tous", unknown:"Inconnu", videogame:"Jeu vidéo", multi:"Multi",
    home:"Accueil", explore:"Explorer", discover:"Découvrir", profile:"Profil",
    logout:"Déco", loginBtn:"Connexion",
    badge:"Votre journal JoystickLog",
    heroRate:"Notez", heroCritic:"Critiquez", heroShare:"Partagez",
    heroTagline:"De la Game Boy à la PS5, chaque jeu a marqué ta vie — fait par un gamer, pour les gamers.",
    spotRank:"N°{n} de l'année", yearTitle:"Le top de l'année", yearSub:"Sorties des 12 derniers mois, classées par la note des joueurs", calSub:"Les dates de sortie à venir, mois par mois", calTBD:"date à confirmer", calToday:"Aujourd'hui", calMore:"Voir les {n} sorties", calLess:"Réduire", classicsTitle:"Les incontournables", classicsSub:"Les jeux les mieux notés de tous les temps",
    heroTitle:"Tous les jeux auxquels tu as joué, au même endroit.", heroDesc:"Note tes jeux, écris ce que tu en as pensé et garde une trace de ta ludothèque — de la Game Boy à la PS5.",
    startFree:"Créer mon journal", exploreGames:"Parcourir les jeux",
    igdbGames:"Jeux IGDB", free:"Gratuit", myRatings:"Mes notes", myList:"Ma liste",
    topRated:"Les mieux notés", topGames:"Top jeux", exploreAll:"Tout explorer →", loadError:"Chargement impossible.",
    scrollHint:"Défiler",
    igdbTag:"IGDB · Millions de jeux", exploreTitle:"Explorer", searchPlaceholder:"Titre, série, genre…",
    noResults:'Aucun résultat pour "{q}"', endResults:"— Fin des résultats —", searching:"Recherche…",
    discoverTag:"Recommandations", discoverTitle:"Découvrir",
    discoverDesc:"Sélectionne tes univers — on trouve ton prochain jeu parmi des millions de titres.",
    yourTastes:"Tes goûts", noDiscoResults:"Aucun résultat. Essaie d'autres préférences !", pickTastes:"Choisis tes goûts pour commencer",
    profileWaiting:"Ton profil t'attend",
    profileLoginDesc:"Connecte-toi pour suivre ta progression, noter tes jeux et construire ta collection.",
    loginArrow:"Se connecter →", player:"Joueur",
    gamesRated:"Jeux notés", inMyList:"Dans ma liste", wantToPlay:"Envie de jouer", avgRating:"Note moyenne",
    wishlistSection:"Envie de jouer", collection:"Collection",
    noRated:"Aucun jeu noté", startExplore:"Commence à explorer et noter des jeux", exploreArrow:"Explorer les jeux →",
    welcomeBack:"Bon retour", joinJoystickLog:"Rejoindre JoystickLog", welcomeNew:"Bienvenue sur JoystickLog", welcomeNewDesc:"Crée ton journal de jeux, c'est gratuit.",
    accessCollection:"Accède à ta collection", freeForever:"Gratuit, pour toujours",
    loginTab:"Connexion", signupTab:"Inscription",
    usernamePlaceholder:"Nom d'utilisateur", passwordPlaceholder:"Mot de passe (6 min)",
    loginSubmit:"Se connecter", signupSubmit:"Créer mon compte",
    fillFields:"Remplis tous les champs.", invalidEmail:"Adresse email invalide.", pwShort:"Mot de passe trop court (6 min).",
    accountCreated:"Compte créé ! Vérifie ton email.", badCreds:"Email ou mot de passe incorrect.",
    myRating:"Ma note", savedLabel:"Publiée", communityReviews:"Avis", ofCommunity:"de la communauté",
    reviewPublished:"Critique publiée", myReview:"Ma critique", rateGame:"Notez ce jeu",
    editBtn:"Modifier", choose:"Choisissez",
    reviewPlaceholder:"Partagez votre ressenti, vos points forts, ce qui vous a marqué…",
    loginToReview:"Connectez-vous pour écrire une critique",
    publishing:"Publication…", publishBtn:"Publier", loginBtn2:"Se connecter",
    readLess:"Réduire ↑", readMore:"Lire la suite ↓", synopsis:"Synopsis",
    platform:"Plateforme", releaseYear:"Année de sortie", mainGenre:"Genre principal",
    communityCount:"Avis communauté", beFirst:"Soyez le premier",
    dlcSection:"DLC & Extensions", content:"contenu", contents:"contenus",
    dlcDLC:"DLC", dlcExpansion:"Extension", dlcStandalone:"Extension standalone",
    communitySection:"Avis de la communauté", avisCount:"avis",
    noReviews:"Aucun avis pour l'instant.\nSoyez le premier à en laisser un !", member:"Membre",
    enableSound:"Activer le son", muteSound:"Couper le son",
    pseudoLabel:"Pseudo", pseudoSaved:"Pseudo sauvegardé !", pseudoPlaceholder:"Ton pseudo…",
    trendingTag:"Sorties récentes", trendingTitle:"Tendances",
    upcomingTag:"Prochainement", upcomingTitle:"Bientôt disponible",
    gemsTag:"Jeux sous-estimés", gemsTitle:"Pépites cachées",
    communityRatings:"Notes publiées", communityTracked:"Jeux suivis",
    activityTag:"Activité récente", activityTitle:"Feed communauté", noActivity:"Aucune activité pour l'instant",
    popularTag:"Le plus noté", popularTitle:"Populaire sur JoystickLog",
    badgesTag:"Tes accomplissements", badgesTitle:"Badges",
    listsTitle:"Mes listes", createList:"Nouvelle liste", listNamePlaceholder:"Nom de la liste…",
    addToList:"Ajouter à une liste", noLists:"Aucune liste créée", listCreated:"Liste créée !", addedToList:"Ajouté !",
    statsDistribution:"Distribution des notes", statsStatus:"Répartition des statuts",
    forgotPw:"Mot de passe oublié ?", forgotTitle:"Réinitialiser", forgotDesc:"Entrez votre email — on vous envoie un lien.",
    forgotSent:"Lien envoyé ! Vérifiez votre boîte mail.", backToLogin:"← Retour", sendLink:"Envoyer →",
    resetPwTitle:"Nouveau mot de passe", resetPwDesc:"Choisissez un nouveau mot de passe pour votre compte.",
    resetPwConfirm:"Confirmer le mot de passe", resetPwMismatch:"Les mots de passe ne correspondent pas.", resetPwDone:"Mot de passe mis à jour !", savePw:"Enregistrer",
    share:"Partager", shareX:"Partager sur X", copyLink:"Copier le lien", linkCopied:"Lien copié !",
    settings_title:"Paramètres", settings_save:"Enregistrer",
    settings_tab_profile:"Profil", settings_tab_account:"Compte", settings_tab_privacy:"Confidentialité", settings_tab_danger:"Danger",
    settings_username:"Nom d'utilisateur", settings_bio:"Bio", settings_bio_placeholder:"Dis-nous qui tu es en quelques mots…", settings_avatar:"Avatar",
    settings_current_email:"Email actuel :", settings_new_email:"Nouvel email", settings_change_email:"Changer l'email",
    settings_new_pw:"Nouveau mot de passe", settings_confirm_pw:"Confirmer le mot de passe", settings_change_pw:"Changer le mot de passe",
    settings_phone:"Numéro de téléphone", settings_phone_hint:"Privé : visible uniquement par toi.",
    settings_public_profile:"Profil public", settings_public_desc:"Ton profil est visible par les autres joueurs.",
    settings_delete_title:"Supprimer mon compte", settings_delete_desc:"Cette action est irréversible. Toutes tes notes, avis et listes seront définitivement supprimés.",
    settings_delete_confirm_label:"Tape SUPPRIMER pour confirmer", settings_delete_btn:"Supprimer définitivement mon compte",
    settings_saved:"Modifications enregistrées !", settings_email_sent:"Email de confirmation envoyé !",
    settings_pw_saved:"Mot de passe mis à jour !", settings_err_username:"Le pseudo ne peut pas être vide.",
    settings_err_pw_match:"Les mots de passe ne correspondent pas.", settings_err_delete_confirm:"Tape exactement SUPPRIMER pour confirmer.",
  },
  en: {
    s_wishlist:"Want to play", s_playing:"Playing", s_completed:"Completed", s_dropped:"Dropped",
    r1:"Terrible", r2:"Bad", r3:"Poor", r4:"Disappointing", r5:"OK", r6:"Good", r7:"Very good", r8:"Excellent", r9:"Masterpiece", r10:"Perfect ✦",
    all:"All", unknown:"Unknown", videogame:"Video game", multi:"Multi",
    home:"Home", explore:"Explore", discover:"Discover", profile:"Profile",
    logout:"Logout", loginBtn:"Login",
    badge:"Your JoystickLog",
    heroRate:"Rate", heroCritic:"Review", heroShare:"Share",
    heroTagline:"From Game Boy to PS5, every game left its mark — made by a gamer, for gamers.",
    spotRank:"#{n} of the year", yearTitle:"Best of the year", yearSub:"Released in the last 12 months, ranked by player score", calSub:"Upcoming release dates, month by month", calTBD:"date TBA", calToday:"Today", calMore:"See all {n} releases", calLess:"Show less", classicsTitle:"All-time greats", classicsSub:"The highest rated games ever",
    heroTitle:"Every game you've played, in one place.", heroDesc:"Rate your games, write down what you thought and keep track of your backlog — from Game Boy to PS5.",
    startFree:"Start my log", exploreGames:"Browse games",
    igdbGames:"IGDB Games", free:"Free", myRatings:"My ratings", myList:"My list",
    topRated:"Top rated", topGames:"Top games", exploreAll:"Explore all →", loadError:"Failed to load.",
    scrollHint:"Scroll",
    igdbTag:"IGDB · Millions of games", exploreTitle:"Explore", searchPlaceholder:"Title, series, genre…",
    noResults:'No results for "{q}"', endResults:"— End of results —", searching:"Searching…",
    discoverTag:"Recommendations", discoverTitle:"Discover",
    discoverDesc:"Pick your favourite universes — we find your next game among millions of titles.",
    yourTastes:"Your tastes", noDiscoResults:"No results. Try different preferences!", pickTastes:"Pick your tastes to get started",
    profileWaiting:"Your profile awaits",
    profileLoginDesc:"Log in to track your progress, rate your games and build your collection.",
    loginArrow:"Log in →", player:"Player",
    gamesRated:"Games rated", inMyList:"In my list", wantToPlay:"Want to play", avgRating:"Avg rating",
    wishlistSection:"Want to play", collection:"Collection",
    noRated:"No games rated yet", startExplore:"Start exploring and rating games", exploreArrow:"Explore games →",
    welcomeBack:"Welcome back", joinJoystickLog:"Join JoystickLog", welcomeNew:"Welcome to JoystickLog", welcomeNewDesc:"Start your gaming log, it's free.",
    accessCollection:"Access your collection", freeForever:"Free, forever",
    loginTab:"Login", signupTab:"Sign up",
    usernamePlaceholder:"Username", passwordPlaceholder:"Password (6 min)",
    loginSubmit:"Log in", signupSubmit:"Create my account",
    fillFields:"Please fill in all fields.", invalidEmail:"Invalid email address.", pwShort:"Password too short (6 min).",
    accountCreated:"Account created! Check your email.", badCreds:"Incorrect email or password.",
    myRating:"My rating", savedLabel:"Saved", communityReviews:"Reviews", ofCommunity:"from the community",
    reviewPublished:"Review published", myReview:"My review", rateGame:"Rate this game",
    editBtn:"Edit", choose:"Choose",
    reviewPlaceholder:"Share your thoughts, highlights, what stood out…",
    loginToReview:"Log in to write a review",
    publishing:"Publishing…", publishBtn:"Publish", loginBtn2:"Log in",
    readLess:"Show less ↑", readMore:"Read more ↓", synopsis:"Synopsis",
    platform:"Platform", releaseYear:"Release year", mainGenre:"Main genre",
    communityCount:"Community reviews", beFirst:"Be the first",
    dlcSection:"DLC & Extensions", content:"content", contents:"contents",
    dlcDLC:"DLC", dlcExpansion:"Expansion", dlcStandalone:"Standalone expansion",
    communitySection:"Community reviews", avisCount:"reviews",
    noReviews:"No reviews yet.\nBe the first to leave one!", member:"Member",
    enableSound:"Enable sound", muteSound:"Mute",
    pseudoLabel:"Username", pseudoSaved:"Username saved!", pseudoPlaceholder:"Your username…",
    trendingTag:"Recent releases", trendingTitle:"Trending",
    upcomingTag:"Coming soon", upcomingTitle:"Upcoming",
    gemsTag:"Underrated", gemsTitle:"Hidden gems",
    communityRatings:"Ratings", communityTracked:"Games tracked",
    activityTag:"Recent activity", activityTitle:"Community feed", noActivity:"No activity yet",
    popularTag:"Most rated", popularTitle:"Popular on JoystickLog",
    badgesTag:"Your achievements", badgesTitle:"Badges",
    listsTitle:"My lists", createList:"New list", listNamePlaceholder:"List name…",
    addToList:"Add to a list", noLists:"No lists yet", listCreated:"List created!", addedToList:"Added!",
    statsDistribution:"Rating distribution", statsStatus:"Status breakdown",
    forgotPw:"Forgot password?", forgotTitle:"Reset password", forgotDesc:"Enter your email — we'll send you a reset link.",
    forgotSent:"Link sent! Check your inbox.", backToLogin:"← Back", sendLink:"Send →",
    resetPwTitle:"New password", resetPwDesc:"Choose a new password for your account.",
    resetPwConfirm:"Confirm password", resetPwMismatch:"Passwords don't match.", resetPwDone:"Password updated!", savePw:"Save",
    share:"Share", shareX:"Share on X", copyLink:"Copy link", linkCopied:"Link copied!",
    settings_title:"Settings", settings_save:"Save",
    settings_tab_profile:"Profile", settings_tab_account:"Account", settings_tab_privacy:"Privacy", settings_tab_danger:"Danger",
    settings_username:"Username", settings_bio:"Bio", settings_bio_placeholder:"Tell us a bit about yourself…", settings_avatar:"Avatar",
    settings_current_email:"Current email:", settings_new_email:"New email", settings_change_email:"Change email",
    settings_new_pw:"New password", settings_confirm_pw:"Confirm password", settings_change_pw:"Change password",
    settings_phone:"Phone number", settings_phone_hint:"Private: only visible to you.",
    settings_public_profile:"Public profile", settings_public_desc:"Your profile is visible to other players.",
    settings_delete_title:"Delete my account", settings_delete_desc:"This action is irreversible. All your ratings, reviews and lists will be permanently deleted.",
    settings_delete_confirm_label:"Type DELETE to confirm", settings_delete_btn:"Permanently delete my account",
    settings_saved:"Changes saved!", settings_email_sent:"Confirmation email sent!",
    settings_pw_saved:"Password updated!", settings_err_username:"Username cannot be empty.",
    settings_err_pw_match:"Passwords don't match.", settings_err_delete_confirm:"Type exactly DELETE to confirm.",
  },
  de: {
    s_wishlist:"Möchte spielen", s_playing:"Spiele gerade", s_completed:"Abgeschlossen", s_dropped:"Abgebrochen",
    r1:"Schrecklich", r2:"Schlecht", r3:"Schwach", r4:"Enttäuschend", r5:"OK", r6:"Gut", r7:"Sehr gut", r8:"Hervorragend", r9:"Meisterwerk", r10:"Perfekt ✦",
    all:"Alle", unknown:"Unbekannt", videogame:"Videospiel", multi:"Multi",
    home:"Startseite", explore:"Entdecken", discover:"Empfehlungen", profile:"Profil",
    logout:"Abmelden", loginBtn:"Anmelden",
    badge:"Dein Gaming-Tagebuch",
    heroRate:"Bewerten", heroCritic:"Rezensieren", heroShare:"Teilen",
    heroTagline:"Von Game Boy bis PS5 — jedes Spiel hat eine Spur hinterlassen. Gemacht von einem Gamer, für Gamer.",
    spotRank:"Nr. {n} des Jahres", yearTitle:"Die Besten des Jahres", yearSub:"Erschienen in den letzten 12 Monaten, nach Spielerwertung", calSub:"Kommende Release-Termine, Monat für Monat", calTBD:"Termin offen", calToday:"Heute", calMore:"Alle {n} Releases", calLess:"Weniger", classicsTitle:"Die Klassiker", classicsSub:"Die bestbewerteten Spiele aller Zeiten",
    heroTitle:"Jedes Spiel, das du gespielt hast – an einem Ort.", heroDesc:"Bewerte deine Spiele, halte fest, was du davon hältst, und behalte deinen Backlog im Blick – von Game Boy bis PS5.",
    startFree:"Mein Tagebuch starten", exploreGames:"Spiele durchsuchen",
    igdbGames:"IGDB-Spiele", free:"Kostenlos", myRatings:"Meine Bewertungen", myList:"Meine Liste",
    topRated:"Am besten bewertet", topGames:"Top Spiele", exploreAll:"Alle anzeigen →", loadError:"Laden fehlgeschlagen.",
    scrollHint:"Scrollen",
    igdbTag:"IGDB · Millionen Spiele", exploreTitle:"Entdecken", searchPlaceholder:"Titel, Serie, Genre…",
    noResults:'Keine Ergebnisse für "{q}"', endResults:"— Ende der Ergebnisse —", searching:"Suche…",
    discoverTag:"Empfehlungen", discoverTitle:"Entdecken",
    discoverDesc:"Wähle deine Lieblingsuniversen — wir finden dein nächstes Spiel.",
    yourTastes:"Deine Vorlieben", noDiscoResults:"Keine Ergebnisse. Andere Vorlieben ausprobieren!", pickTastes:"Wähle deine Vorlieben",
    profileWaiting:"Dein Profil wartet", profileLoginDesc:"Melde dich an, um deinen Fortschritt zu verfolgen.",
    loginArrow:"Anmelden →", player:"Spieler",
    gamesRated:"Bewertete Spiele", inMyList:"In meiner Liste", wantToPlay:"Möchte spielen", avgRating:"Durchschnitt",
    wishlistSection:"Möchte spielen", collection:"Sammlung",
    noRated:"Noch keine Spiele bewertet", startExplore:"Entdecke und bewerte Spiele", exploreArrow:"Spiele entdecken →",
    welcomeBack:"Willkommen zurück", joinJoystickLog:"JoystickLog beitreten", welcomeNew:"Willkommen bei JoystickLog", welcomeNewDesc:"Leg dein Spiele-Tagebuch an, kostenlos.",
    accessCollection:"Zugriff auf deine Sammlung", freeForever:"Kostenlos, für immer",
    loginTab:"Anmelden", signupTab:"Registrieren",
    usernamePlaceholder:"Benutzername", passwordPlaceholder:"Passwort (min. 6)",
    loginSubmit:"Anmelden", signupSubmit:"Konto erstellen",
    fillFields:"Bitte alle Felder ausfüllen.", invalidEmail:"Ungültige E-Mail-Adresse.", pwShort:"Passwort zu kurz (min. 6).",
    accountCreated:"Konto erstellt! E-Mail überprüfen.", badCreds:"Falsche E-Mail oder Passwort.",
    myRating:"Meine Bewertung", savedLabel:"Gespeichert", communityReviews:"Bewertungen", ofCommunity:"der Community",
    reviewPublished:"Rezension veröffentlicht", myReview:"Meine Rezension", rateGame:"Spiel bewerten",
    editBtn:"Bearbeiten", choose:"Wählen",
    reviewPlaceholder:"Teile deine Gedanken…", loginToReview:"Anmelden um zu rezensieren",
    publishing:"Veröffentliche…", publishBtn:"Veröffentlichen", loginBtn2:"Anmelden",
    readLess:"Weniger ↑", readMore:"Mehr lesen ↓", synopsis:"Synopsis",
    platform:"Plattform", releaseYear:"Erscheinungsjahr", mainGenre:"Hauptgenre",
    communityCount:"Community-Bewertungen", beFirst:"Sei der Erste",
    dlcSection:"DLC & Erweiterungen", content:"Inhalt", contents:"Inhalte",
    dlcDLC:"DLC", dlcExpansion:"Erweiterung", dlcStandalone:"Eigenständige Erweiterung",
    communitySection:"Community-Bewertungen", avisCount:"Bewertungen",
    noReviews:"Noch keine Bewertungen.\nSei der Erste!", member:"Mitglied",
    enableSound:"Ton aktivieren", muteSound:"Stummschalten",
    pseudoLabel:"Benutzername", pseudoSaved:"Benutzername gespeichert!", pseudoPlaceholder:"Dein Benutzername…",
    trendingTag:"Neue Releases", trendingTitle:"Angesagt",
    upcomingTag:"Demnächst", upcomingTitle:"Demnächst verfügbar",
    gemsTag:"Unterschätzt", gemsTitle:"Versteckte Perlen",
    communityRatings:"Bewertungen", communityTracked:"Verfolgte Spiele",
    activityTag:"Letzte Aktivität", activityTitle:"Community-Feed", noActivity:"Noch keine Aktivität",
    popularTag:"Am häufigsten bewertet", popularTitle:"Beliebt auf JoystickLog",
    badgesTag:"Deine Errungenschaften", badgesTitle:"Abzeichen",
    listsTitle:"Meine Listen", createList:"Neue Liste", listNamePlaceholder:"Listenname…",
    addToList:"Zur Liste hinzufügen", noLists:"Noch keine Listen", listCreated:"Liste erstellt!", addedToList:"Hinzugefügt!",
    statsDistribution:"Bewertungsverteilung", statsStatus:"Statusübersicht",
    settings_title:"Einstellungen", settings_save:"Speichern",
    settings_tab_profile:"Profil", settings_tab_account:"Konto", settings_tab_privacy:"Datenschutz", settings_tab_danger:"Gefahr",
    settings_username:"Benutzername", settings_bio:"Bio", settings_bio_placeholder:"Erzähl uns etwas über dich…", settings_avatar:"Avatar",
    settings_current_email:"Aktuelle E-Mail:", settings_new_email:"Neue E-Mail", settings_change_email:"E-Mail ändern",
    settings_new_pw:"Neues Passwort", settings_confirm_pw:"Passwort bestätigen", settings_change_pw:"Passwort ändern",
    settings_phone:"Telefonnummer", settings_phone_hint:"Privat: nur für dich sichtbar.",
    settings_public_profile:"Öffentliches Profil", settings_public_desc:"Dein Profil ist für andere Spieler sichtbar.",
    settings_delete_title:"Konto löschen", settings_delete_desc:"Diese Aktion ist irreversibel. Alle Bewertungen, Rezensionen und Listen werden dauerhaft gelöscht.",
    settings_delete_confirm_label:"Gib LÖSCHEN ein, um zu bestätigen", settings_delete_btn:"Konto dauerhaft löschen",
    settings_saved:"Änderungen gespeichert!", settings_email_sent:"Bestätigungs-E-Mail gesendet!",
    settings_pw_saved:"Passwort aktualisiert!", settings_err_username:"Benutzername darf nicht leer sein.",
    settings_err_pw_match:"Passwörter stimmen nicht überein.", settings_err_delete_confirm:"Gib genau LÖSCHEN ein.",
  },
  es: {
    s_wishlist:"Quiero jugar", s_playing:"Jugando", s_completed:"Completado", s_dropped:"Abandonado",
    r1:"Pésimo", r2:"Malo", r3:"Mediocre", r4:"Decepcionante", r5:"Regular", r6:"Bueno", r7:"Muy bueno", r8:"Excelente", r9:"Obra maestra", r10:"Perfecto ✦",
    all:"Todos", unknown:"Desconocido", videogame:"Videojuego", multi:"Multi",
    home:"Inicio", explore:"Explorar", discover:"Descubrir", profile:"Perfil",
    logout:"Salir", loginBtn:"Iniciar sesión",
    badge:"Tu diario gamer",
    heroRate:"Valora", heroCritic:"Critica", heroShare:"Comparte",
    heroTagline:"De Game Boy a PS5, cada juego dejó su huella — hecho por un gamer, para gamers.",
    spotRank:"N.º {n} del año", yearTitle:"Lo mejor del año", yearSub:"Lanzados en los últimos 12 meses, por nota de los jugadores", calSub:"Próximos lanzamientos, mes a mes", calTBD:"fecha por confirmar", calToday:"Hoy", calMore:"Ver los {n} lanzamientos", calLess:"Ver menos", classicsTitle:"Imprescindibles", classicsSub:"Los juegos mejor valorados de la historia",
    heroTitle:"Todos los juegos que has jugado, en un solo lugar.", heroDesc:"Puntúa tus juegos, escribe lo que te parecieron y lleva el control de tu colección, de Game Boy a PS5.",
    startFree:"Crear mi diario", exploreGames:"Ver juegos",
    igdbGames:"Juegos IGDB", free:"Gratis", myRatings:"Mis valoraciones", myList:"Mi lista",
    topRated:"Mejor valorados", topGames:"Top juegos", exploreAll:"Explorar todo →", loadError:"Error al cargar.",
    scrollHint:"Desplazar",
    igdbTag:"IGDB · Millones de juegos", exploreTitle:"Explorar", searchPlaceholder:"Título, saga, género…",
    noResults:'Sin resultados para "{q}"', endResults:"— Fin de resultados —", searching:"Buscando…",
    discoverTag:"Recomendaciones", discoverTitle:"Descubrir",
    discoverDesc:"Elige tus universos favoritos — encontramos tu próximo juego entre millones.",
    yourTastes:"Tus gustos", noDiscoResults:"Sin resultados. ¡Prueba otras preferencias!", pickTastes:"Elige tus gustos para empezar",
    profileWaiting:"Tu perfil te espera", profileLoginDesc:"Inicia sesión para seguir tu progreso.",
    loginArrow:"Iniciar sesión →", player:"Jugador",
    gamesRated:"Juegos valorados", inMyList:"En mi lista", wantToPlay:"Quiero jugar", avgRating:"Nota media",
    wishlistSection:"Quiero jugar", collection:"Colección",
    noRated:"Sin juegos valorados", startExplore:"Empieza a explorar y valorar juegos", exploreArrow:"Explorar juegos →",
    welcomeBack:"Bienvenido de vuelta", joinJoystickLog:"Unirse a JoystickLog", welcomeNew:"Bienvenido a JoystickLog", welcomeNewDesc:"Crea tu diario de juegos, es gratis.",
    accessCollection:"Accede a tu colección", freeForever:"Gratis, para siempre",
    loginTab:"Iniciar sesión", signupTab:"Registrarse",
    usernamePlaceholder:"Nombre de usuario", passwordPlaceholder:"Contraseña (mín. 6)",
    loginSubmit:"Iniciar sesión", signupSubmit:"Crear mi cuenta",
    fillFields:"Rellena todos los campos.", invalidEmail:"Dirección de email inválida.", pwShort:"Contraseña demasiado corta (mín. 6).",
    accountCreated:"¡Cuenta creada! Revisa tu email.", badCreds:"Email o contraseña incorrectos.",
    myRating:"Mi valoración", savedLabel:"Guardado", communityReviews:"Reseñas", ofCommunity:"de la comunidad",
    reviewPublished:"Reseña publicada", myReview:"Mi reseña", rateGame:"Valorar este juego",
    editBtn:"Editar", choose:"Elige",
    reviewPlaceholder:"Comparte tus impresiones…", loginToReview:"Inicia sesión para escribir una reseña",
    publishing:"Publicando…", publishBtn:"Publicar", loginBtn2:"Iniciar sesión",
    readLess:"Mostrar menos ↑", readMore:"Leer más ↓", synopsis:"Sinopsis",
    platform:"Plataforma", releaseYear:"Año de lanzamiento", mainGenre:"Género principal",
    communityCount:"Reseñas comunidad", beFirst:"Sé el primero",
    dlcSection:"DLC & Expansiones", content:"contenido", contents:"contenidos",
    dlcDLC:"DLC", dlcExpansion:"Expansión", dlcStandalone:"Expansión independiente",
    communitySection:"Reseñas de la comunidad", avisCount:"reseñas",
    noReviews:"Aún no hay reseñas.\n¡Sé el primero!", member:"Miembro",
    enableSound:"Activar sonido", muteSound:"Silenciar",
    pseudoLabel:"Usuario", pseudoSaved:"¡Usuario guardado!", pseudoPlaceholder:"Tu usuario…",
    trendingTag:"Lanzamientos recientes", trendingTitle:"Tendencias",
    upcomingTag:"Próximamente", upcomingTitle:"Próximos lanzamientos",
    gemsTag:"Infravalorados", gemsTitle:"Joyas ocultas",
    communityRatings:"Valoraciones", communityTracked:"Juegos seguidos",
    activityTag:"Actividad reciente", activityTitle:"Feed comunidad", noActivity:"Sin actividad por ahora",
    popularTag:"Más valorados", popularTitle:"Popular en JoystickLog",
    badgesTag:"Tus logros", badgesTitle:"Insignias",
    listsTitle:"Mis listas", createList:"Nueva lista", listNamePlaceholder:"Nombre de la lista…",
    addToList:"Añadir a una lista", noLists:"Sin listas", listCreated:"¡Lista creada!", addedToList:"¡Añadido!",
    statsDistribution:"Distribución de notas", statsStatus:"Desglose de estados",
    settings_title:"Ajustes", settings_save:"Guardar",
    settings_tab_profile:"Perfil", settings_tab_account:"Cuenta", settings_tab_privacy:"Privacidad", settings_tab_danger:"Peligro",
    settings_username:"Nombre de usuario", settings_bio:"Bio", settings_bio_placeholder:"Cuéntanos algo sobre ti…", settings_avatar:"Avatar",
    settings_current_email:"Email actual:", settings_new_email:"Nuevo email", settings_change_email:"Cambiar email",
    settings_new_pw:"Nueva contraseña", settings_confirm_pw:"Confirmar contraseña", settings_change_pw:"Cambiar contraseña",
    settings_phone:"Número de teléfono", settings_phone_hint:"Privado: solo tú puedes verlo.",
    settings_public_profile:"Perfil público", settings_public_desc:"Tu perfil es visible para otros jugadores.",
    settings_delete_title:"Eliminar mi cuenta", settings_delete_desc:"Esta acción es irreversible. Todas tus notas, reseñas y listas serán eliminadas permanentemente.",
    settings_delete_confirm_label:"Escribe ELIMINAR para confirmar", settings_delete_btn:"Eliminar permanentemente mi cuenta",
    settings_saved:"¡Cambios guardados!", settings_email_sent:"¡Email de confirmación enviado!",
    settings_pw_saved:"¡Contraseña actualizada!", settings_err_username:"El nombre de usuario no puede estar vacío.",
    settings_err_pw_match:"Las contraseñas no coinciden.", settings_err_delete_confirm:"Escribe exactamente ELIMINAR para confirmar.",
  },
  pt: {
    s_wishlist:"Quero jogar", s_playing:"Jogando", s_completed:"Completado", s_dropped:"Abandonado",
    r1:"Péssimo", r2:"Mau", r3:"Medíocre", r4:"Decepcionante", r5:"OK", r6:"Bom", r7:"Muito bom", r8:"Excelente", r9:"Obra-prima", r10:"Perfeito ✦",
    all:"Todos", unknown:"Desconhecido", videogame:"Jogo", multi:"Multi",
    home:"Início", explore:"Explorar", discover:"Descobrir", profile:"Perfil",
    logout:"Sair", loginBtn:"Entrar",
    badge:"Seu diário gamer",
    heroRate:"Avalie", heroCritic:"Critique", heroShare:"Compartilhe",
    heroTagline:"Do Game Boy ao PS5, cada jogo deixou sua marca — feito por um gamer, para gamers.",
    spotRank:"Nº {n} do ano", yearTitle:"O melhor do ano", yearSub:"Lançados nos últimos 12 meses, pela nota dos jogadores", calSub:"Próximos lançamentos, mês a mês", calTBD:"data a confirmar", calToday:"Hoje", calMore:"Ver os {n} lançamentos", calLess:"Ver menos", classicsTitle:"Clássicos absolutos", classicsSub:"Os jogos mais bem avaliados de todos os tempos",
    heroTitle:"Todos os jogos que você já jogou, num só lugar.", heroDesc:"Avalie seus jogos, escreva o que achou e acompanhe sua coleção — do Game Boy ao PS5.",
    startFree:"Criar meu diário", exploreGames:"Ver jogos",
    igdbGames:"Jogos IGDB", free:"Grátis", myRatings:"Minhas notas", myList:"Minha lista",
    topRated:"Mais bem avaliados", topGames:"Top jogos", exploreAll:"Explorar tudo →", loadError:"Falha ao carregar.",
    scrollHint:"Rolar",
    igdbTag:"IGDB · Milhões de jogos", exploreTitle:"Explorar", searchPlaceholder:"Título, série, género…",
    noResults:'Sem resultados para "{q}"', endResults:"— Fim dos resultados —", searching:"Buscando…",
    discoverTag:"Recomendações", discoverTitle:"Descobrir",
    discoverDesc:"Escolha seus universos favoritos — encontramos seu próximo jogo.",
    yourTastes:"Seus gostos", noDiscoResults:"Sem resultados. Tente outras preferências!", pickTastes:"Escolha seus gostos para começar",
    profileWaiting:"Seu perfil espera por você", profileLoginDesc:"Entre para acompanhar seu progresso.",
    loginArrow:"Entrar →", player:"Jogador",
    gamesRated:"Jogos avaliados", inMyList:"Na minha lista", wantToPlay:"Quero jogar", avgRating:"Nota média",
    wishlistSection:"Quero jogar", collection:"Coleção",
    noRated:"Nenhum jogo avaliado", startExplore:"Comece a explorar e avaliar jogos", exploreArrow:"Explorar jogos →",
    welcomeBack:"Bem-vindo de volta", joinJoystickLog:"Entrar no JoystickLog", welcomeNew:"Bem-vindo ao JoystickLog", welcomeNewDesc:"Crie seu diário de jogos, é grátis.",
    accessCollection:"Acesse sua coleção", freeForever:"Grátis, para sempre",
    loginTab:"Entrar", signupTab:"Cadastrar",
    usernamePlaceholder:"Nome de usuário", passwordPlaceholder:"Senha (mín. 6)",
    loginSubmit:"Entrar", signupSubmit:"Criar minha conta",
    fillFields:"Preencha todos os campos.", invalidEmail:"Endereço de email inválido.", pwShort:"Senha muito curta (mín. 6).",
    accountCreated:"Conta criada! Verifique seu email.", badCreds:"Email ou senha incorretos.",
    myRating:"Minha nota", savedLabel:"Salvo", communityReviews:"Avaliações", ofCommunity:"da comunidade",
    reviewPublished:"Avaliação publicada", myReview:"Minha avaliação", rateGame:"Avaliar este jogo",
    editBtn:"Editar", choose:"Escolher",
    reviewPlaceholder:"Compartilhe suas impressões…", loginToReview:"Entre para escrever uma avaliação",
    publishing:"Publicando…", publishBtn:"Publicar", loginBtn2:"Entrar",
    readLess:"Mostrar menos ↑", readMore:"Ler mais ↓", synopsis:"Sinopse",
    platform:"Plataforma", releaseYear:"Ano de lançamento", mainGenre:"Gênero principal",
    communityCount:"Avaliações comunidade", beFirst:"Seja o primeiro",
    dlcSection:"DLC & Expansões", content:"conteúdo", contents:"conteúdos",
    dlcDLC:"DLC", dlcExpansion:"Expansão", dlcStandalone:"Expansão standalone",
    communitySection:"Avaliações da comunidade", avisCount:"avaliações",
    noReviews:"Ainda sem avaliações.\nSeja o primeiro!", member:"Membro",
    enableSound:"Ativar som", muteSound:"Silenciar",
    pseudoLabel:"Usuário", pseudoSaved:"Usuário salvo!", pseudoPlaceholder:"Seu usuário…",
    trendingTag:"Lançamentos recentes", trendingTitle:"Em alta",
    upcomingTag:"Em breve", upcomingTitle:"Próximos lançamentos",
    gemsTag:"Subestimados", gemsTitle:"Joias escondidas",
    communityRatings:"Avaliações", communityTracked:"Jogos seguidos",
    activityTag:"Atividade recente", activityTitle:"Feed comunidade", noActivity:"Sem atividade por enquanto",
    popularTag:"Mais avaliados", popularTitle:"Popular no JoystickLog",
    badgesTag:"Suas conquistas", badgesTitle:"Badges",
    listsTitle:"Minhas listas", createList:"Nova lista", listNamePlaceholder:"Nome da lista…",
    addToList:"Adicionar a uma lista", noLists:"Sem listas", listCreated:"Lista criada!", addedToList:"Adicionado!",
    statsDistribution:"Distribuição das notas", statsStatus:"Divisão por status",
    settings_title:"Configurações", settings_save:"Salvar",
    settings_tab_profile:"Perfil", settings_tab_account:"Conta", settings_tab_privacy:"Privacidade", settings_tab_danger:"Perigo",
    settings_username:"Nome de usuário", settings_bio:"Bio", settings_bio_placeholder:"Conta um pouco sobre você…", settings_avatar:"Avatar",
    settings_current_email:"Email atual:", settings_new_email:"Novo email", settings_change_email:"Alterar email",
    settings_new_pw:"Nova senha", settings_confirm_pw:"Confirmar senha", settings_change_pw:"Alterar senha",
    settings_phone:"Número de telefone", settings_phone_hint:"Privado: visível apenas para você.",
    settings_public_profile:"Perfil público", settings_public_desc:"Seu perfil é visível para outros jogadores.",
    settings_delete_title:"Excluir minha conta", settings_delete_desc:"Esta ação é irreversível. Todas as suas notas, avaliações e listas serão excluídas permanentemente.",
    settings_delete_confirm_label:"Digite EXCLUIR para confirmar", settings_delete_btn:"Excluir permanentemente minha conta",
    settings_saved:"Alterações salvas!", settings_email_sent:"Email de confirmação enviado!",
    settings_pw_saved:"Senha atualizada!", settings_err_username:"O nome de usuário não pode estar vazio.",
    settings_err_pw_match:"As senhas não coincidem.", settings_err_delete_confirm:"Digite exatamente EXCLUIR para confirmar.",
  },
};

const detectLang = () => {
  if (typeof navigator === "undefined") return "fr";
  const code = (navigator.language || "fr").slice(0,2).toLowerCase();
  return TRANSLATIONS[code] ? code : "en";
};

/* Invite links (/?ref=pseudo): remembered for 30 days on this browser, then claimed once
   the visitor has an account. No reward attached, it only shows up as a count on the inviter's profile. */
const REF_KEY = "jl_ref";
const saveRef = ref => { try { localStorage.setItem(REF_KEY, JSON.stringify({ ref, at: Date.now() })); } catch {} };
const readRef = () => {
  try {
    const v = JSON.parse(localStorage.getItem(REF_KEY) || "null");
    return v && typeof v.ref === "string" && Date.now() - v.at < 30 * 86400e3 ? v.ref : null;
  } catch { return null; }
};
const clearRef = () => { try { localStorage.removeItem(REF_KEY); } catch {} };
const cleanRef = v => { const r = String(v || "").replace(/[<>]/g, "").trim().slice(0, 50); return r.length >= 2 ? r : null; };

const PENDING_RATE_KEY = "jl_pending_rate";
const savePendingRate = id => { try { localStorage.setItem(PENDING_RATE_KEY, JSON.stringify({ id: String(id), at: Date.now() })); } catch {} };
const clearPendingRate = () => { try { localStorage.removeItem(PENDING_RATE_KEY); } catch {} };
const readPendingRate = () => {
  try {
    const v = JSON.parse(localStorage.getItem(PENDING_RATE_KEY) || "null");
    if (v && /^\d+$/.test(v.id) && Date.now() - v.at < 864e5) return v.id;
    clearPendingRate();
  } catch {}
  return null;
};

const formatRating = r => r ? Math.min(10, Math.round(r / 10)) : null;
const formatCover  = url => {
  if (!url) return null;
  if (url.startsWith('http')) return url; // RAWG full URL
  return `https:${url.replace("t_thumb","t_cover_big_2x")}`; // IGDB relative URL
};
const formatYear   = ts  => ts  ? new Date(ts * 1000).getFullYear() : "—";
const formatGame   = g   => ({
  id:          g.id,
  title:       g.name || "Inconnu",
  platform:    g.platforms?.[0]?.name || null,
  allPlatforms:g.platforms?.map(p => p.name) || [],
  year:        formatYear(g.first_release_date),
  genre:       g.genres?.[0]?.name || null,
  cover:       formatCover(g.cover?.url),
  rating:      formatRating(g.rating),
  pressRating: g.aggregated_rating ? Math.round(g.aggregated_rating) : null,
  pressCount:  g.aggregated_rating_count || 0,
  reviews:     g.total_rating_count || 0,
  tags:        g.genres?.map(x => x.name)?.slice(0,4) || [],
  summary:     g.summary || "",
  videoId:     g.videos?.[0]?.video_id || null,
  art:         g.artworks?.[0]?.image_id || g.screenshots?.[0]?.image_id || null,
  shots:       g.screenshots ? g.screenshots.map(x => x.image_id).filter(Boolean).slice(0, 10) : undefined,
  arts:        g.artworks ? g.artworks.map(x => x.image_id).filter(Boolean).slice(0, 4) : undefined,
  releaseTs:   g.first_release_date || null,
  hypes:       g.hypes || 0,
});
const fmtList = (arr, needRating = false) => (arr || []).map(formatGame).filter(g => g.cover && (!needRating || g.rating));

const timeAgo = ts => {
  if (!ts) return "";
  const s = (Date.now() - new Date(ts).getTime()) / 1000;
  if (s < 60) return "à l'instant";
  if (s < 3600) return `il y a ${Math.floor(s/60)} min`;
  if (s < 86400) return `il y a ${Math.floor(s/3600)} h`;
  return `il y a ${Math.floor(s/86400)} j`;
};


const PLATFORM_IDS = {
  "PS5":167,"PS4":48,"PS3":9,"PS2":8,"PlayStation":7,
  "Xbox Series X":169,"Xbox Series S":169,"Xbox One":49,"Xbox 360":12,"Xbox":11,
  "Nintendo Switch":130,"Nintendo Switch OLED":130,"Wii U":41,"Wii":5,"GameCube":21,
  "Nintendo 64":4,"Super Nintendo":19,"NES":18,
  "Game Boy Advance":24,"GBA SP":24,"Game Boy Color":22,"Game Boy":33,
  "Nintendo DS":20,"Nintendo 3DS":37,"New Nintendo 3DS":137,
  "PSP":38,"PS Vita":46,
  "PC":6,"Steam Deck":6,"Mac":14,"Linux":3,
  "iOS":39,"Android":34,
  "Dreamcast":23,"Sega Mega Drive":29,"Sega Saturn":32,
  "Sega Master System":35,"Sega Game Gear":35,"Sega 32X":30,
  "Atari 2600":59,"Atari 7800":60,"Atari Jaguar":62,"Atari Lynx":61,
  "Neo Geo":80,"TurboGrafx-16":86,"3DO":50,
  "Commodore 64":15,"Amiga":16,"Arcade":52,
};

/* ── CSS ─────────────────────────────────────────────────── */
const CSS = `
  :root{
    --c-bg:#0c0b10;--c-nav:rgba(12,11,16,.94);--c-modal:#16141c;
    --c-input:rgba(255,255,255,.04);--c-el:rgba(255,255,255,.025);
    --c-text:#e4e0da;--c-text-2:rgba(255,255,255,.7);--c-text-3:rgba(255,255,255,.56);--c-text-4:rgba(255,255,255,.38);
    --accent-2:#8ea6ff;--accent-2-soft:rgba(142,166,255,.14);--good:#5ad48f;--warn:#f2c04e;--bad:#ff6470;
    --c-border:rgba(255,255,255,.08);--c-border-s:rgba(255,255,255,.06);
    --c-card-a:#16141c;--c-card-b:#121017;--c-skel-a:#141219;--c-skel-b:#1c1a22;
    --ease:cubic-bezier(.2,.7,.2,1);
  }
  *,*::before,*::after{box-sizing:border-box;margin:0;padding:0;}
  html{scroll-behavior:smooth;}
  body{background:var(--c-bg);color:var(--c-text);font-family:var(--f-body);}
  ::selection{background:rgba(255,107,53,.35);color:#fff;}
  ::-webkit-scrollbar{width:8px;height:8px;}
  ::-webkit-scrollbar-track{background:transparent;}
  ::-webkit-scrollbar-thumb{background:rgba(255,255,255,.12);border-radius:99px;border:2px solid var(--c-bg);}
  ::-webkit-scrollbar-thumb:hover{background:rgba(255,255,255,.2);}
  textarea,input,button{font-family:var(--f-ui);}
  img{-webkit-user-drag:none;}

  /* Display font: slightly condensed Archivo for headings */
  h1,h2,h3,.section-title,[style*="--f-display"]{font-stretch:88%;}

  @keyframes fadeUp   {from{opacity:0;transform:translateY(10px);}to{opacity:1;transform:none;}}
  @keyframes slideUp  {from{opacity:0;transform:translateY(24px);}to{opacity:1;transform:none;}}
  @keyframes fadeIn   {from{opacity:0;}to{opacity:1;}}
  @keyframes scaleIn  {from{opacity:0;transform:scale(.97);}to{opacity:1;transform:none;}}
  @keyframes pulse    {0%,100%{opacity:.4;}50%{opacity:1;}}
  @keyframes spin     {to{transform:rotate(360deg);}}
  @keyframes shimmer  {from{background-position:-700px 0;}to{background-position:700px 0;}}
  @keyframes popIn    {from{transform:scale(.6);opacity:0;}to{transform:none;opacity:1;}}
  @keyframes joystickTilt{0%,100%{transform:rotate(0deg);}25%{transform:rotate(14deg);}75%{transform:rotate(-14deg);}}

  .fu,.fu2,.fu3,.fu4{animation:fadeUp .35s var(--ease) both;}
  .fi{animation:fadeIn .3s ease both;}

  @media (prefers-reduced-motion: reduce){
    *,*::before,*::after{animation-duration:.01ms!important;animation-iteration-count:1!important;transition-duration:.01ms!important;scroll-behavior:auto!important;}
  }

  /* ── Cards ── */
  .card{
    cursor:pointer;border-radius:10px;overflow:hidden;
    background:var(--c-card-a);
    border:1px solid var(--c-border-s);
    transition:transform .2s var(--ease),border-color .2s;
    position:relative;
  }
  .card img{transition:transform .4s var(--ease);}
  @media (hover:hover){
    .card:hover{transform:translateY(-3px);border-color:rgba(255,255,255,.18);}
    .card:hover img{transform:scale(1.03);}
    .card:hover .card-play{opacity:1;}
    .card:hover .play-btn{transform:none;}
  }
  .card:active{transform:translateY(-1px);}
  .card-play{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;background:rgba(0,0,0,.25);opacity:0;transition:opacity .2s;z-index:2;}
  .play-btn{width:44px;height:44px;border-radius:50%;background:rgba(12,11,16,.8);border:1px solid rgba(255,255,255,.2);display:flex;align-items:center;justify-content:center;font-size:14px;color:#fff;transform:scale(.9);transition:transform .2s var(--ease),background .15s;}
  .play-btn:hover{background:var(--accent)!important;border-color:var(--accent)!important;}

  .row{background:var(--c-el);border:1px solid var(--c-border-s);border-radius:10px;transition:background .15s,border-color .15s;cursor:pointer;}
  .row:hover{background:rgba(255,255,255,.045);border-color:var(--c-border);}

  /* ── Buttons ── */
  .btn{background:var(--accent);color:#160800;border:none;border-radius:8px;padding:12px 24px;font-family:var(--f-ui);font-weight:700;font-size:14px;cursor:pointer;transition:background .15s,transform .1s;}
  .btn:hover{background:#ff7d4d;}
  .btn:active{transform:translateY(1px);}
  .btn:disabled{opacity:.4;cursor:not-allowed;transform:none;}
  .btn-ghost{background:transparent;border:1px solid var(--c-border);color:var(--c-text-2);cursor:pointer;border-radius:8px;padding:12px 22px;font-family:var(--f-ui);font-weight:600;font-size:14px;transition:border-color .15s,color .15s,background .15s;display:inline-flex;align-items:center;}
  .btn-ghost:hover{border-color:rgba(255,255,255,.25);color:var(--c-text);}

  /* ── Inputs ── */
  .inp{background:var(--c-input);border:1px solid var(--c-border);border-radius:8px;color:var(--c-text);padding:12px 14px;font-size:14px;width:100%;outline:none;transition:border-color .15s;}
  .inp:focus{border-color:rgba(255,107,53,.6);}
  .inp::placeholder{color:var(--c-text-4);}

  /* ── Skeleton ── */
  .skel{background:linear-gradient(90deg,var(--c-skel-a) 25%,var(--c-skel-b) 50%,var(--c-skel-a) 75%);background-size:700px 100%;animation:shimmer 1.6s linear infinite;border-radius:8px;}

  /* ── Nav ── */
  .nav-btn{background:transparent;border:none;padding:8px 14px;font-family:var(--f-ui);font-weight:600;font-size:14px;cursor:pointer;transition:color .15s;color:var(--c-text-3);position:relative;}
  .nav-btn::after{content:'';position:absolute;bottom:-1px;left:14px;right:14px;height:2px;background:var(--accent);transform:scaleX(0);transition:transform .2s var(--ease);}
  .nav-btn:hover{color:var(--c-text);}
  .nav-btn.active{color:var(--c-text);}
  .nav-btn.active::after{transform:scaleX(1);}
  .nav-center{display:flex;}
  .nav-icon{width:34px;height:34px;border-radius:8px;background:transparent;border:1px solid var(--c-border);color:var(--c-text-3);cursor:pointer;display:flex;align-items:center;justify-content:center;transition:color .15s,border-color .15s;}
  .nav-icon:hover{color:var(--c-text);border-color:rgba(255,255,255,.22);}

  /* ── Chips & Tags ── */
  .chip{background:transparent;border:1px solid var(--c-border);border-radius:6px;padding:5px 12px;font-size:12px;font-weight:600;font-family:var(--f-ui);cursor:pointer;transition:border-color .15s,color .15s,background .15s;color:var(--c-text-3);white-space:nowrap;}
  .chip:hover{border-color:rgba(255,255,255,.22);color:var(--c-text);}
  .chip.on{background:var(--accent);border-color:var(--accent);color:#160800;}
  .tag{background:transparent;border:1px solid var(--c-border);border-radius:6px;padding:8px 14px;font-size:13px;font-weight:600;font-family:var(--f-ui);cursor:pointer;transition:border-color .15s,color .15s,background .15s;color:var(--c-text-2);}
  .tag:hover{border-color:rgba(255,255,255,.24);color:var(--c-text);}
  .tag.on{background:rgba(255,107,53,.14);border-color:rgba(255,107,53,.6);color:#ffb08f;}

  .spin{width:16px;height:16px;border:2px solid rgba(255,255,255,.12);border-top-color:var(--accent);border-radius:50%;animation:spin .7s linear infinite;flex-shrink:0;}
  .status-btn{border:none;border-radius:8px;padding:9px 15px;font-family:var(--f-ui);font-weight:600;font-size:13px;cursor:pointer;transition:background .15s,color .15s,border-color .15s;display:flex;align-items:center;gap:6px;}

  /* ── Section headers ── */
  .section-label{font-size:13px;color:var(--c-text-3);font-weight:500;font-family:var(--f-ui);margin-bottom:6px;}
  .section-title{font-family:var(--f-display);font-weight:800;font-size:32px;color:var(--c-text);letter-spacing:-.5px;line-height:1.05;}
  .sect-h{display:flex;align-items:center;gap:14px;}

  /* ── Horizontal scroll cards ── */
  .hscroll{display:flex;gap:14px;overflow-x:auto;padding-bottom:12px;scrollbar-width:none;scroll-snap-type:x proximity;overscroll-behavior-x:contain;-webkit-overflow-scrolling:touch;}
  .hscroll::-webkit-scrollbar{display:none;}
  .hcard{flex-shrink:0;width:148px;cursor:pointer;scroll-snap-align:start;}
  .hcard-img{border-radius:8px;overflow:hidden;aspect-ratio:3/4;background:rgba(255,255,255,.04);margin-bottom:9px;position:relative;border:1px solid var(--c-border-s);transition:border-color .2s,transform .2s var(--ease);}
  @media (hover:hover){.hcard:hover .hcard-img{border-color:rgba(255,255,255,.2);transform:translateY(-3px);}}
  .hs-arrow{position:absolute;top:38%;transform:translateY(-50%);z-index:10;width:34px;height:34px;border-radius:50%;background:#1a1820;border:1px solid var(--c-border);color:var(--c-text-2);cursor:pointer;display:flex;align-items:center;justify-content:center;transition:border-color .15s,color .15s,opacity .15s;}
  .hs-arrow:hover{border-color:rgba(255,255,255,.3);color:#fff;}
  @media (hover:none){.hs-arrow{display:none!important;}}

  /* ── Section divider ── */
  .sect-divider{height:1px;background:var(--c-border-s);margin:56px 0;}

  /* ── Accent word (was animated gradient) ── */
  .grad-text{color:var(--accent);}

  /* ── Cinematic game page ── */
  .cinematic-hero{position:relative;height:100vh;min-height:620px;overflow:hidden;display:flex;align-items:flex-end;}
  .cinematic-bg{position:absolute;inset:0;background-size:cover;background-position:center;filter:brightness(.32);transform:scale(1.03);transition:transform 6s ease;}
  .cinematic-overlay{position:absolute;inset:0;background:linear-gradient(to top,var(--c-bg) 0%,rgba(12,11,16,.8) 35%,rgba(12,11,16,.1) 72%,transparent 100%);}
  .cinematic-tint{position:absolute;inset:0;pointer-events:none;background:radial-gradient(ellipse 70% 60% at 15% 100%,color-mix(in srgb,var(--ga) 26%,transparent) 0%,transparent 70%);mix-blend-mode:screen;opacity:.9;transition:background .6s ease;}
  .gp-root ::selection{background:color-mix(in srgb,var(--ga) 45%,transparent);}
  .gp-label{font-family:var(--f-mono);font-size:11px;font-weight:700;letter-spacing:.12em;text-transform:uppercase;color:var(--ga);margin-bottom:12px;}
  .gp-label span{color:var(--c-text-4);margin-left:6px;}
  .gp-shots{display:grid;grid-template-columns:repeat(auto-fill,minmax(180px,1fr));gap:8px;}
  .gp-shot{padding:0;border:1px solid var(--c-border-s);border-radius:8px;overflow:hidden;background:rgba(255,255,255,.04);cursor:zoom-in;aspect-ratio:16/9;transition:border-color .2s,transform .2s var(--ease);}
  .gp-shot img{width:100%;height:100%;object-fit:cover;display:block;}
  @media (hover:hover){.gp-shot:hover{border-color:color-mix(in srgb,var(--ga) 60%,transparent);transform:translateY(-2px);}}
  .lb{position:fixed;inset:0;z-index:3000;background:rgba(6,5,9,.94);display:flex;align-items:center;justify-content:center;animation:fadeIn .15s ease;touch-action:pan-y;}
  .lb-img{max-width:min(1400px,94vw);max-height:86vh;border-radius:6px;box-shadow:0 30px 90px rgba(0,0,0,.6);animation:scaleIn .2s var(--ease);user-select:none;-webkit-user-drag:none;}
  .lb-btn{position:absolute;width:44px;height:44px;border-radius:50%;border:1px solid rgba(255,255,255,.16);background:rgba(20,18,26,.8);color:#fff;font-size:22px;line-height:1;cursor:pointer;display:flex;align-items:center;justify-content:center;}
  .lb-btn:hover{background:rgba(40,38,48,.95);}
  .lb-close{top:18px;right:18px;font-size:15px;}
  .lb-prev{left:18px;top:50%;transform:translateY(-50%);}
  .lb-next{right:18px;top:50%;transform:translateY(-50%);}
  .lb-count{position:absolute;bottom:20px;left:50%;transform:translateX(-50%);font-family:var(--f-mono);font-size:12px;color:rgba(255,255,255,.6);}
  @media(max-width:768px){.lb-prev,.lb-next{display:none;}.gp-shots{grid-template-columns:repeat(2,minmax(0,1fr));}}
  .cinematic-overlay-2{position:absolute;inset:0;background:linear-gradient(to right,rgba(12,11,16,.9) 0%,rgba(12,11,16,.1) 60%,transparent 100%);}
  .yt-bg-wrap{position:absolute;inset:0;overflow:hidden;pointer-events:none;}
  .yt-bg-wrap iframe{position:absolute;top:50%;left:50%;width:177.78vh;height:100vh;min-width:100%;min-height:56.25vw;transform:translate(-50%,-50%);border:none;opacity:.6;}

  /* ── Stat cards ── */
  .stat-card{background:var(--c-el);border:1px solid var(--c-border-s);border-radius:10px;padding:20px 22px;min-width:120px;}
  .stat-mini{padding:2px 0;text-align:left;cursor:default;}

  /* ── Profile ── */
  .profile-banner{position:relative;border-radius:12px;overflow:hidden;background:var(--c-el);border:1px solid var(--c-border-s);padding:28px 26px;}
  .glass-panel{background:var(--c-el);border:1px solid var(--c-border);border-radius:12px;}
  .gp-grid{display:grid;grid-template-columns:260px minmax(0,1fr);gap:36px;align-items:start;}
  .gp-grid>*{min-width:0;}

  /* ── Activity feed ── */
  .activity-item{display:flex;gap:14px;padding:14px;border-radius:10px;border:1px solid var(--c-border-s);background:var(--c-el);transition:background .15s,border-color .15s;cursor:pointer;}
  .activity-item:hover{background:rgba(255,255,255,.045);border-color:var(--c-border);}

  @media(max-width:900px){.gp-grid{grid-template-columns:minmax(0,1fr)!important;}}

  /* ── Footer ── */
  .site-footer{border-top:1px solid var(--c-border-s);padding:40px 0 36px;margin-top:80px;}
  .site-footer a,.site-footer button{color:var(--c-text-3);background:none;border:none;cursor:pointer;font-family:var(--f-ui);font-size:13px;font-weight:500;text-decoration:none;transition:color .15s;padding:0;}
  .site-footer a:hover,.site-footer button:hover{color:var(--c-text);}
  .legal-modal-overlay{position:fixed;inset:0;background:rgba(0,0,0,.78);z-index:9999;display:flex;align-items:center;justify-content:center;padding:20px;animation:fadeIn .2s ease;}
  .nl-banner{position:fixed;left:20px;bottom:20px;z-index:900;width:min(400px,calc(100vw - 40px));background:#16141c;border:1px solid rgba(255,255,255,.1);border-radius:16px;padding:18px 18px 16px;box-shadow:0 18px 50px rgba(0,0,0,.55);animation:fadeUp .4s cubic-bezier(.2,.8,.2,1)}
  .nl-x{position:absolute;top:10px;right:10px;width:28px;height:28px;border-radius:8px;border:none;background:transparent;color:rgba(255,255,255,.5);font-size:20px;line-height:1;cursor:pointer}
  .nl-x:hover{color:#fff;background:rgba(255,255,255,.06)}
  .nl-no{background:none;border:1px solid rgba(255,255,255,.12);color:var(--c-text-2);border-radius:8px;padding:9px 16px;font-family:var(--f-ui);font-weight:600;font-size:13px;cursor:pointer}
  .nl-no:hover{color:#fff;border-color:rgba(255,255,255,.25)}
  @media (max-width:640px){.nl-banner{left:12px;right:12px;width:auto;bottom:calc(84px + env(safe-area-inset-bottom))}}
  .legal-modal{background:var(--c-modal);border:1px solid var(--c-border);border-radius:14px;max-width:640px;width:100%;max-height:80vh;overflow-y:auto;padding:32px 34px;}
  @media(max-width:640px){.site-footer{margin-bottom:80px;}.legal-modal{padding:24px 20px;}}

  /* ── Spotlight hero ── */
  .spot{--spot-bg:#0c0b10;position:relative;min-height:clamp(560px,84vh,760px);display:flex;align-items:flex-end;overflow:hidden;background:var(--spot-bg);isolation:isolate;}
  .spot-bg{position:absolute;inset:0;z-index:-1;}
  .spot-layer{position:absolute;inset:0;opacity:0;transition:opacity 1.1s ease;}
  .spot-layer.on{opacity:1;}
  .spot-layer picture{display:contents;}
  .spot-layer img{width:100%;height:100%;object-fit:cover;object-position:center 30%;display:block;transform:scale(1.04);will-change:transform;}
  .spot-layer.on img{animation:kenBurns 16s ease-out forwards;}
  .spot-layer img.spot-cover-fallback{filter:blur(18px) brightness(.55);transform:scale(1.2);}
  .spot-shade{position:absolute;inset:0;background:radial-gradient(ellipse 48% 55% at 82% 88%,rgba(12,11,16,.82) 0%,rgba(12,11,16,0) 100%),linear-gradient(90deg,rgba(12,11,16,.94) 0%,rgba(12,11,16,.72) 38%,rgba(12,11,16,.15) 72%,rgba(12,11,16,.35) 100%),linear-gradient(0deg,var(--spot-bg) 0%,rgba(12,11,16,0) 42%),linear-gradient(180deg,rgba(12,11,16,.55) 0%,rgba(12,11,16,0) 22%);}
  .spot-inner{position:relative;width:100%;max-width:1180px;margin:0 auto;padding:120px 22px 56px;display:grid;grid-template-columns:minmax(0,1fr) 360px;gap:56px;align-items:end;}
  .spot-pitch h1{font-family:var(--f-display);font-weight:800;font-stretch:88%;font-size:clamp(42px,5.6vw,80px);line-height:.94;letter-spacing:-2px;color:#fff;max-width:660px;text-wrap:balance;margin-bottom:22px;}
  .spot-pitch p{font-size:17px;color:rgba(255,255,255,.72);max-width:470px;line-height:1.6;margin-bottom:32px;}
  .spot-ghost{background:rgba(12,11,16,.35)!important;border-color:rgba(255,255,255,.28)!important;color:#fff!important;}
  .spot-info{animation:fadeUp .5s var(--ease) both;text-shadow:0 1px 12px rgba(0,0,0,.6);}
  .spot-kicker{font-family:var(--f-mono);font-size:11px;font-weight:700;letter-spacing:.14em;text-transform:uppercase;color:var(--accent-2);}
  .btn.btn-light{background:#f4f1ec;color:#0c0b10;}
  @media (hover:hover){.btn.btn-light:hover{background:#fff;}}
  .spot-title{display:block;font-family:var(--f-display);font-weight:800;font-stretch:88%;font-size:30px;line-height:1.02;letter-spacing:-.6px;color:#fff;text-decoration:none;margin:9px 0 10px;text-wrap:balance;}
  .spot-title:hover{text-decoration:underline;text-decoration-thickness:2px;text-underline-offset:4px;}
  .spot-meta{display:flex;gap:12px;flex-wrap:wrap;font-family:var(--f-mono);font-size:12px;color:rgba(255,255,255,.6);}
  .spot-meta span+span::before{content:"·";margin-right:12px;color:rgba(255,255,255,.3);}
  .spot-thumbs{display:grid;grid-template-columns:repeat(5,1fr);gap:8px;margin-top:20px;}
  .spot-thumb{padding:0;background:none;border:none;cursor:pointer;opacity:.45;transition:opacity .25s,transform .25s var(--ease);}
  .spot-thumb.on{opacity:1;}
  @media (hover:hover){.spot-thumb:hover{opacity:.9;transform:translateY(-2px);}}
  .spot-thumb img{width:100%;aspect-ratio:3/4;object-fit:cover;display:block;border-radius:5px;background:rgba(255,255,255,.06);}
  .spot-prog{display:block;height:2px;margin-top:7px;border-radius:1px;background:rgba(255,255,255,.16);overflow:hidden;}
  .spot-prog-fill{display:block;height:100%;background:#fff;transform-origin:left;animation:spotProg 7000ms linear forwards;}
  .spot-prog-fill.static{animation:none;transform:none;}
  @keyframes spotProg{from{transform:scaleX(0)}to{transform:scaleX(1)}}
  @keyframes kenBurns{from{transform:scale(1.04)}to{transform:scale(1.13) translate3d(-1%,-1%,0)}}

  /* ── Sections ── */
  .home-sec{margin-top:84px;}

  /* ── Top 10 ── */
  .t10-row{gap:6px!important;padding-top:6px;}
  .t10{flex-shrink:0;display:flex;align-items:flex-end;text-decoration:none;scroll-snap-align:start;padding-right:14px;}
  .t10-n{font-family:var(--f-display);font-weight:900;font-stretch:75%;font-size:196px;line-height:.74;letter-spacing:-14px;color:transparent;-webkit-text-stroke:2px rgba(255,255,255,.26);margin-right:-26px;user-select:none;transition:-webkit-text-stroke-color .25s;padding-bottom:52px;}
  .t10:first-child .t10-n{-webkit-text-stroke-color:var(--accent);}
  .t10-col{position:relative;z-index:1;width:156px;}
  .t10-cover{position:relative;aspect-ratio:3/4;border-radius:8px;overflow:hidden;background:rgba(255,255,255,.05);border:1px solid var(--c-border-s);box-shadow:-14px 0 28px rgba(12,11,16,.7);transition:transform .25s var(--ease),border-color .25s;}
  .t10-cover img{width:100%;height:100%;object-fit:cover;display:block;}
  @media (hover:hover){.t10:hover .t10-cover{transform:translateY(-4px);border-color:rgba(255,255,255,.22);}.t10:hover .t10-n{-webkit-text-stroke-color:rgba(255,255,255,.6);}.t10:first-child:hover .t10-n{-webkit-text-stroke-color:var(--accent);}}
  .t10-title{margin-top:10px;font-family:var(--f-ui);font-weight:600;font-size:14px;color:#fff;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}
  .t10-meta{display:flex;gap:8px;margin-top:3px;font-family:var(--f-mono);font-size:12px;color:var(--c-text-3);white-space:nowrap;overflow:hidden;}
  .t10-meta span:last-child{overflow:hidden;text-overflow:ellipsis;}

  /* ── Release calendar ── */
  .cal-group{margin-bottom:28px;}
  .cal-month{display:flex;justify-content:space-between;align-items:baseline;font-family:var(--f-mono);font-size:12px;font-weight:700;letter-spacing:.1em;text-transform:uppercase;color:rgba(255,255,255,.8);border-bottom:1px solid var(--c-border);padding-bottom:10px;margin-bottom:6px;}
  .cal-month-n{color:var(--c-text-4);font-weight:500;}
  .cal-grid{display:grid;grid-template-columns:1fr 1fr;column-gap:28px;}
  .cal-row{display:flex;align-items:center;gap:6px;border-radius:8px;transition:background .15s;}
  .cal-link{flex:1;min-width:0;display:flex;align-items:center;gap:14px;padding:10px 6px 10px 4px;text-decoration:none;}
  .cal-bell{flex-shrink:0;width:34px;height:34px;border-radius:8px;border:1px solid transparent;background:none;color:var(--c-text-3);cursor:pointer;display:flex;align-items:center;justify-content:center;transition:color .15s,background .15s,border-color .15s;margin-right:4px;}
  .cal-bell:hover{color:#fff;border-color:var(--c-border);}
  .cal-bell.on{color:var(--accent-2);background:var(--accent-2-soft);}
  .cal-bell.on svg{animation:bellRing .5s ease;}
  @keyframes bellRing{0%,100%{transform:rotate(0)}20%{transform:rotate(14deg)}40%{transform:rotate(-12deg)}60%{transform:rotate(8deg)}80%{transform:rotate(-4deg)}}

  /* ── Nav search pill ── */
  .nav-search{display:flex;align-items:center;gap:8px;height:34px;padding:0 10px 0 11px;border-radius:8px;border:1px solid var(--c-border);background:rgba(255,255,255,.03);color:var(--c-text-3);cursor:pointer;font-family:var(--f-ui);font-size:13px;font-weight:500;transition:color .15s,border-color .15s;}
  .nav-search:hover{color:#fff;border-color:rgba(255,255,255,.22);}
  .nav-search kbd{font-family:var(--f-mono);font-size:10.5px;color:var(--c-text-3);border:1px solid var(--c-border);border-radius:4px;padding:1px 5px;margin-left:10px;}

  /* ── Recap banner ── */
  .recap-banner{display:flex;align-items:center;gap:22px;padding:18px 24px;border-radius:12px;background:linear-gradient(100deg,#1d1830 0%,#15131b 60%);border:1px solid rgba(142,166,255,.22);text-decoration:none;overflow:hidden;position:relative;transition:border-color .2s,transform .2s var(--ease);}
  @media (hover:hover){.recap-banner:hover{border-color:rgba(142,166,255,.5);transform:translateY(-2px);}.recap-banner:hover .recap-go{color:#fff;}}
  .recap-year{font-family:var(--f-display);font-weight:900;font-stretch:75%;font-size:58px;line-height:.8;letter-spacing:-3px;color:transparent;-webkit-text-stroke:1.5px var(--accent);flex-shrink:0;}
  .recap-k{display:block;font-family:var(--f-mono);font-size:11px;font-weight:700;letter-spacing:.12em;text-transform:uppercase;color:var(--accent-2);margin-bottom:5px;}
  .recap-t{display:block;font-family:var(--f-display);font-weight:800;font-size:20px;color:#fff;letter-spacing:-.3px;}
  .recap-go{font-family:var(--f-ui);font-weight:700;font-size:14px;color:var(--c-text-2);white-space:nowrap;transition:color .15s;}
  @media (hover:hover){.cal-row:hover{background:rgba(255,255,255,.045);}.cal-link:hover .cal-title{color:var(--accent-2);}}
  .cal-date{width:44px;flex-shrink:0;display:flex;flex-direction:column;align-items:center;}
  .cal-d{font-family:var(--f-mono);font-weight:700;font-size:22px;color:#fff;line-height:1;}
  .cal-m{font-family:var(--f-mono);font-size:11px;text-transform:uppercase;color:var(--c-text-3);margin-top:4px;letter-spacing:.06em;}
  .cal-cover{width:40px;height:53px;border-radius:4px;object-fit:cover;flex-shrink:0;background:rgba(255,255,255,.06);}
  .cal-title{font-family:var(--f-ui);font-weight:600;font-size:15px;color:#fff;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;transition:color .15s;}
  .cal-plat{font-size:12px;color:var(--c-text-3);margin-top:3px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}
  .cal-count{flex-shrink:0;font-family:var(--f-mono);font-size:12px;font-weight:700;padding:4px 8px;border-radius:4px;background:rgba(255,255,255,.06);color:var(--c-text-2);}
  .cal-count.soon{color:var(--accent-2);background:var(--accent-2-soft);}

  /* ── Mobile bottom nav ── */
  .mob-nav-bar{display:none;position:fixed;bottom:0;left:0;right:0;z-index:200;background:rgba(12,11,16,.97);border-top:1px solid var(--c-border);padding-bottom:env(safe-area-inset-bottom,0);}
  .mob-nav-btn{flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:3px;background:none;border:none;cursor:pointer;padding:9px 4px 8px;color:var(--c-text-3);transition:color .15s;font-family:var(--f-ui);}
  .mob-nav-btn.active{color:var(--accent);}
  .mob-nav-btn svg{display:block;margin-bottom:1px;}
  .mob-nav-btn span{font-size:11px;font-weight:600;}

  @media(max-width:768px){
    .hide-m{display:none!important;}
    .g2{grid-template-columns:repeat(2,1fr)!important;}
    .nav-center{display:none!important;}
    .nav-btn{padding:8px 10px!important;font-size:13px!important;}
    .mob-nav-bar{display:flex!important;}
    .top-nav{padding:0 16px!important;height:56px!important;}
    .main-container{padding:0 16px 96px!important;}
    .hero-txt{padding:44px 20px 48px!important;}
    .hero-h1{font-size:clamp(36px,10vw,56px)!important;letter-spacing:-1px!important;}
    .hero-btns{flex-direction:column!important;align-items:stretch!important;gap:10px!important;}
    .hero-btns>*{width:100%!important;text-align:center!important;justify-content:center!important;}
    .hero-stats{gap:22px!important;margin-top:32px!important;}
    .top-games-grid{grid-template-columns:1fr 1fr!important;}
    .top-games-grid>:first-child{grid-column:1/-1!important;}
    .explore-hdr{flex-direction:column!important;align-items:stretch!important;}
    .explore-search{width:100%!important;}
    .explore-search input{width:100%!important;}
    .section-title{font-size:26px!important;}
    .news-grid{grid-template-columns:1fr!important;}
    .spot{min-height:0;}
    .spot-inner{grid-template-columns:1fr;gap:36px;padding:72px 16px 36px;}
    .spot-shade{background:linear-gradient(0deg,var(--spot-bg) 0%,rgba(12,11,16,.82) 45%,rgba(12,11,16,.45) 100%);}
    .spot-title{font-size:24px;}
    .spot-thumbs{gap:6px;}
    .home-sec{margin-top:60px;}
    .t10-n{font-size:140px;letter-spacing:-10px;margin-right:-18px;padding-bottom:50px;}
    .t10-col{width:124px;}
    .cal-grid{grid-template-columns:1fr;}
    .recap-banner{gap:14px;padding:14px 16px;}
    .recap-year{font-size:40px;letter-spacing:-2px;}
    .recap-t{font-size:16px;}
    .recap-go{display:none;}
    .nav-search{width:34px;padding:0;justify-content:center;}
  }
  @media(min-width:769px) and (max-width:1000px){.news-grid{grid-template-columns:repeat(2,1fr)!important;}}
`;

/* ── RING ──────────────────────────────────────────────────── */
const Ring = ({ value, size = 52 }) => {
  const color = rc(value);
  const r = (size - 7) / 2;
  const circ = 2 * Math.PI * r;
  const fill = value ? (value / 10) * circ : 0;
  return (
    <svg width={size} height={size} style={{ flexShrink: 0 }}>
      <circle cx={size/2} cy={size/2} r={r} fill="rgba(12,11,16,.82)" stroke="rgba(255,255,255,.1)" strokeWidth={3} />
      {value && <circle cx={size/2} cy={size/2} r={r} fill="none" stroke={color} strokeWidth={3}
        strokeDasharray={`${fill} ${circ}`} strokeLinecap="round"
        transform={`rotate(-90 ${size/2} ${size/2})`} />}
      <text x="50%" y="50%" textAnchor="middle" dominantBaseline="central"
        fill={value ? color : "rgba(255,255,255,.2)"}
        fontSize={size < 44 ? 11 : 13} fontWeight="700" style={{ fontFamily:"var(--f-mono)" }}>
        {value || "—"}
      </text>
    </svg>
  );
};

/* ── SKELETON ─────────────────────────────────────────────── */
const Skel = () => (
  <div style={{ borderRadius:14, overflow:"hidden", background:"#0c0d0f", border:"1px solid rgba(255,255,255,.05)" }}>
    <div className="skel" style={{ paddingBottom:"140%" }} />
    <div style={{ padding:"11px 13px 14px" }}>
      <div className="skel" style={{ height:13, width:"78%", marginBottom:6 }} />
      <div className="skel" style={{ height:10, width:"45%" }} />
    </div>
  </div>
);

/* Let the browser handle ctrl/cmd/shift/middle clicks on game links (new tab etc.) */
const isPlainClick = ev => ev.button === 0 && !ev.metaKey && !ev.ctrlKey && !ev.shiftKey && !ev.altKey;

/* ── SCROLL ROW (arrows + snap) ──────────────────────────── */
const ScrollRow = ({ children, className = "", count = 0 }) => {
  const scrollRef = useRef(null);
  const [edges, setEdges] = useState({ l: false, r: true });
  const updateEdges = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    const l = el.scrollLeft > 4;
    const r = el.scrollLeft + el.clientWidth < el.scrollWidth - 4;
    setEdges(p => (p.l === l && p.r === r ? p : { l, r }));
  }, []);
  useEffect(() => { updateEdges(); }, [count, updateEdges]);
  const scroll = dir => {
    const el = scrollRef.current;
    if (el) el.scrollBy({ left: dir * Math.max(300, el.clientWidth * 0.8), behavior: "smooth" });
  };
  return (
    <div style={{ position:"relative" }}>
      <button className="hs-arrow" aria-label="Précédent" onClick={() => scroll(-1)} style={{ left:-17, opacity: edges.l ? 1 : 0, pointerEvents: edges.l ? "auto" : "none" }}>
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"><polyline points="15 18 9 12 15 6"/></svg>
      </button>
      <div ref={scrollRef} className={`hscroll ${className}`} onScroll={updateEdges}>{children}</div>
      <button className="hs-arrow" aria-label="Suivant" onClick={() => scroll(1)} style={{ right:-17, opacity: edges.r ? 1 : 0, pointerEvents: edges.r ? "auto" : "none" }}>
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"><polyline points="9 18 15 12 9 6"/></svg>
      </button>
    </div>
  );
};

/* ── HORIZONTAL SCROLL SECTION ───────────────────────────── */
const HScrollSection = ({ games, onClick, showDate = false }) => (
  <ScrollRow count={games.length}>
    {games.map(g => (
      <a key={g.id} className="hcard" href={gameSlug(g)}
        onClick={ev => { if (!isPlainClick(ev)) return; ev.preventDefault(); onClick(g); }}>
        <div className="hcard-img">
          {g.cover
            ? <img src={g.cover} alt={g.title} loading="lazy" decoding="async" style={{ width:"100%", height:"100%", objectFit:"cover", display:"block" }} />
            : <div style={{ width:"100%", height:"100%", display:"flex", alignItems:"center", justifyContent:"center", color:"var(--c-text-4)", fontSize:12, padding:10, textAlign:"center" }}>{g.title}</div>
          }
          {!showDate && (g.rating || g.avgRating) && (
            <div style={{ position:"absolute", bottom:7, left:7, background:"rgba(12,11,16,.85)", borderRadius:4, padding:"2px 6px", fontSize:11, fontWeight:700, color:rc(g.rating || g.avgRating), fontFamily:"var(--f-mono)" }}>
              {g.rating || g.avgRating}
            </div>
          )}
          {showDate && g.year && (
            <div style={{ position:"absolute", bottom:7, left:7, background:"rgba(12,11,16,.85)", borderRadius:4, padding:"2px 6px", fontSize:11, fontWeight:500, color:"rgba(255,255,255,.75)", fontFamily:"var(--f-mono)" }}>
              {g.year}
            </div>
          )}
        </div>
        <div style={{ fontSize:13, fontWeight:600, color:"rgba(255,255,255,.88)", fontFamily:"var(--f-ui)", lineHeight:1.3, overflow:"hidden", textOverflow:"ellipsis", whiteSpace:"nowrap" }}>
          {g.title}
        </div>
        {g.genre && <div style={{ fontSize:12, color:"var(--c-text-3)", fontFamily:"var(--f-body)", marginTop:2, overflow:"hidden", textOverflow:"ellipsis", whiteSpace:"nowrap" }}>{g.genre}</div>}
      </a>
    ))}
  </ScrollRow>
);

/* ── SECTION HEADER ───────────────────────────────────────── */
const SectionHead = ({ title, sub, right, big = false }) => (
  <div style={{ display:"flex", justifyContent:"space-between", alignItems:"flex-end", gap:16, marginBottom: big ? 28 : 22 }}>
    <div style={{ minWidth:0 }}>
      <h2 style={{ fontFamily:"var(--f-display)", fontWeight:800, fontSize: big ? "clamp(30px,4vw,44px)" : 26, color:"#fff", letterSpacing: big ? "-1px" : "-.4px", lineHeight:1 }}>{title}</h2>
      {sub && <div style={{ fontSize:14, color:"var(--c-text-3)", fontFamily:"var(--f-ui)", marginTop:8 }}>{sub}</div>}
    </div>
    {right}
  </div>
);

/* ── HERO SPOTLIGHT — crossfading artwork of the year's best games ── */
const HeroSpotlight = ({ games, t, user, onOpen, onStart, onExplore, stats, bg = "#0c0b10" }) => {
  const slides = useMemo(() => games.filter(g => g.art || g.cover).slice(0, 5), [games]);
  const [idx, setIdx] = useState(0);
  const [seen, setSeen] = useState(() => new Set([0, 1]));
  const [paused, setPaused] = useState(false);
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const upd = () => setReduced(mq.matches);
    upd(); mq.addEventListener("change", upd);
    return () => mq.removeEventListener("change", upd);
  }, []);
  const go = useCallback(i => {
    const n = slides.length || 1;
    const next = ((i % n) + n) % n;
    setIdx(next);
    setSeen(p => (p.has(next) && p.has((next + 1) % n) ? p : new Set([...p, next, (next + 1) % n])));
  }, [slides.length]);
  const cur = slides[idx];

  return (
    <section className="spot" style={{ "--spot-bg": bg }} onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)}>
      {/* Background layers */}
      <div className="spot-bg" aria-hidden="true">
        {slides.map((g, i) => (
          <div key={g.id} className={`spot-layer${i === idx ? " on" : ""}`}>
            {seen.has(i) && (g.art ? (
              <picture>
                <source media="(max-width: 768px)" srcSet={igdbImg(g.art, "t_720p")} />
                <img src={igdbImg(g.art, "t_1080p")} alt="" decoding="async" fetchPriority={i === 0 ? "high" : "low"} />
              </picture>
            ) : (
              <img src={g.cover} alt="" decoding="async" fetchPriority={i === 0 ? "high" : "low"} className="spot-cover-fallback" />
            ))}
          </div>
        ))}
        <div className="spot-shade" />
      </div>

      <div className="spot-inner">
        {/* Pitch */}
        <div className="spot-pitch">
          <h1 className="fu hero-h1">{t("heroTitle")}</h1>
          <p className="fu">{t("heroDesc")}</p>
          <div className="fu hero-btns" style={{ display:"flex", alignItems:"center", gap:12, flexWrap:"wrap" }}>
            {!user && <button className="btn" onClick={onStart} style={{ padding:"13px 26px", fontSize:15 }}>{t("startFree")}</button>}
            <button className="btn-ghost spot-ghost" onClick={onExplore} style={{ padding:"12px 22px", fontSize:15 }}>{t("exploreGames")}</button>
          </div>
          {stats.length > 0 && (
            <div className="hero-stats" style={{ display:"flex", gap:34, marginTop:40, flexWrap:"wrap" }}>
              {stats.map((st, i) => (
                <div key={i}>
                  <div style={{ fontFamily:"var(--f-mono)", fontWeight:700, fontSize:22, color:"#fff", lineHeight:1, marginBottom:6 }}>{st.n}</div>
                  <div style={{ fontSize:13, color:"rgba(255,255,255,.55)", fontFamily:"var(--f-ui)" }}>{st.l}</div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Now showing */}
        {cur && (
          <div className="spot-panel">
            <div key={cur.id} className="spot-info">
              <div className="spot-kicker">{t("spotRank").replace("{n}", idx + 1)}</div>
              <a href={gameSlug(cur)} className="spot-title" onClick={ev => { if (!isPlainClick(ev)) return; ev.preventDefault(); onOpen(cur); }}>{cur.title}</a>
              <div className="spot-meta">
                {cur.rating && <span style={{ color: rc(cur.rating) }}>{cur.rating}/10</span>}
                {[cur.year, cur.genre].filter(Boolean).map(x => <span key={x}>{x}</span>)}
              </div>
            </div>
            <div className="spot-thumbs">
              {slides.map((g, i) => (
                <button key={g.id} className={`spot-thumb${i === idx ? " on" : ""}`} onClick={() => go(i)} aria-label={g.title} title={g.title}>
                  <img src={g.cover} alt="" loading="lazy" decoding="async" />
                  <span className="spot-prog">
                    {i === idx && !reduced && slides.length > 1 && (
                      <span key={`${idx}`} className="spot-prog-fill" style={{ animationPlayState: paused ? "paused" : "running" }}
                        onAnimationEnd={() => go(idx + 1)} />
                    )}
                    {i === idx && (reduced || slides.length < 2) && <span className="spot-prog-fill static" />}
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </section>
  );
};

/* ── TOP 10 OF THE YEAR — big outlined ranks ─────────────── */
const TopTenRow = ({ games, onClick, userRatings }) => (
  <ScrollRow className="t10-row" count={games.length}>
    {games.map((g, i) => (
      <a key={g.id} className="t10" href={gameSlug(g)}
        onClick={ev => { if (!isPlainClick(ev)) return; ev.preventDefault(); onClick(g); }}>
        <span className="t10-n" aria-hidden="true">{i + 1}</span>
        <div className="t10-col">
          <div className="t10-cover">
            <img src={g.cover} alt={g.title} loading={i < 4 ? "eager" : "lazy"} decoding="async" />
            {userRatings[g.id]?.rating && <div style={{ position:"absolute", top:6, right:6 }}><Ring value={userRatings[g.id].rating} size={34} /></div>}
          </div>
          <div className="t10-title">{g.title}</div>
          <div className="t10-meta">
            <span style={{ color: rc(g.rating) }}>{g.rating}/10</span>
            <span>{g.genre || g.year}</span>
          </div>
        </div>
      </a>
    ))}
  </ScrollRow>
);

/* ── RELEASE CALENDAR ─────────────────────────────────────── */
const ReleaseCalendar = ({ games, onClick, t, lang, watched = {}, onWatch }) => {
  const [open, setOpen] = useState(false);
  const [now] = useState(() => Date.now());
  const groups = useMemo(() => {
    const out = [];
    const byKey = new Map();
    games.forEach(g => {
      if (!g.releaseTs) return;
      const d = new Date(g.releaseTs * 1000);
      // IGDB uses Dec 31 for "sometime this year"
      const tbd = d.getUTCMonth() === 11 && d.getUTCDate() === 31;
      const key = tbd ? `tbd-${d.getUTCFullYear()}` : `${d.getUTCFullYear()}-${d.getUTCMonth()}`;
      if (!byKey.has(key)) {
        const label = tbd
          ? `${d.getUTCFullYear()} · ${t("calTBD")}`
          : d.toLocaleDateString(lang, { month: "long", year: "numeric", timeZone: "UTC" });
        const grp = { key, label: label.charAt(0).toUpperCase() + label.slice(1), tbd, items: [] };
        byKey.set(key, grp); out.push(grp);
      }
      byKey.get(key).items.push({ g, d, tbd });
    });
    // TBD groups go last
    return [...out.filter(x => !x.tbd), ...out.filter(x => x.tbd)];
  }, [games, lang, t]);

  let shown = 0;
  const LIMIT = open ? Infinity : 8;
  return (
    <div>
      {groups.map(grp => {
        if (shown >= LIMIT) return null;
        const items = grp.items.slice(0, LIMIT - shown);
        shown += items.length;
        return (
          <div key={grp.key} className="cal-group">
            <div className="cal-month"><span>{grp.label}</span><span className="cal-month-n">{grp.items.length}</span></div>
            <div className="cal-grid">
              {items.map(({ g, d, tbd }) => {
                const days = Math.ceil((d.getTime() - now) / 86400000);
                return (
                  <div key={g.id} className="cal-row">
                  <a href={gameSlug(g)} className="cal-link" onClick={ev => { if (!isPlainClick(ev)) return; ev.preventDefault(); onClick(g); }}>
                    <div className="cal-date">
                      {tbd ? <span className="cal-d" style={{ fontSize:15 }}>TBA</span> : <>
                        <span className="cal-d">{d.getUTCDate()}</span>
                        <span className="cal-m">{d.toLocaleDateString(lang, { month: "short", timeZone: "UTC" }).replace(".", "")}</span>
                      </>}
                    </div>
                    <img src={g.cover} alt="" loading="lazy" decoding="async" className="cal-cover" />
                    <div style={{ flex:1, minWidth:0 }}>
                      <div className="cal-title">{g.title}</div>
                      <div className="cal-plat">{(g.allPlatforms || []).slice(0, 3).map(p => p.split("(")[0].trim()).join(", ") || g.genre || ""}</div>
                    </div>
                    {!tbd && days >= 0 && <div suppressHydrationWarning className={`cal-count${days <= 30 ? " soon" : ""}`}>{days === 0 ? t("calToday") : `J-${days}`}</div>}
                  </a>
                  {onWatch && (() => {
                    const on = watched[g.id] === "wishlist";
                    return (
                      <button className={`cal-bell${on ? " on" : ""}`} onClick={() => onWatch(g)} aria-pressed={on}
                        aria-label={on ? `Ne plus être prévenu pour ${g.title}` : `Me prévenir à la sortie de ${g.title}`}
                        title={on ? "Tu seras prévenu par mail le jour de la sortie" : "Préviens-moi à la sortie"}>
                        <svg width="15" height="15" viewBox="0 0 24 24" fill={on ? "currentColor" : "none"} stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg>
                      </button>
                    );
                  })()}
                  </div>
                );
              })}
            </div>
          </div>
        );
      })}
      {games.length > 8 && (
        <button className="btn-ghost" onClick={() => setOpen(o => !o)} style={{ marginTop:18, fontSize:13, padding:"8px 16px" }}>
          {open ? t("calLess") : t("calMore").replace("{n}", games.length)}
        </button>
      )}
    </div>
  );
};

/* ── GAME CARD ────────────────────────────────────────────── */
const GameCard = memo(function GameCard({ game, onClick, rank, userRating }) {
  const [e, setE] = useState(false);
  const title = game.title || "";
  return (
    <a className="card" href={gameSlug(game)}
      onClick={ev => { if (!isPlainClick(ev)) return; ev.preventDefault(); onClick(game); }}
      style={{ textDecoration:"none", display:"block" }}>
      <div style={{ position:"relative", paddingBottom:"148%", background:"#121017" }}>
        {game.cover && !e
          ? <img src={game.cover} onError={() => setE(true)} alt={title} loading="lazy" decoding="async" style={{ position:"absolute", inset:0, width:"100%", height:"100%", objectFit:"cover" }} />
          : <div style={{ position:"absolute", inset:0, display:"flex", alignItems:"center", justifyContent:"center", padding:"0 12px" }}>
              <span style={{ color:"var(--c-text-4)", fontSize:12, textAlign:"center", fontFamily:"var(--f-ui)", lineHeight:1.3 }}>{title}</span>
            </div>
        }

        <div style={{ position:"absolute", inset:0, background:"linear-gradient(to top,rgba(12,11,16,.95) 0%,rgba(12,11,16,.55) 30%,transparent 58%)" }} />

        <div className="card-play">
          <div className="play-btn">{game.videoId ? "▶" : "+"}</div>
        </div>

        {rank && (
          <div style={{ position:"absolute", top:8, left:8, background:"rgba(12,11,16,.85)", color:"#fff", borderRadius:4, padding:"2px 7px", fontSize:11, fontWeight:700, fontFamily:"var(--f-mono)" }}>{rank}</div>
        )}
        {userRating && <div style={{ position:"absolute", top:7, right:7, zIndex:3 }}><Ring value={userRating} size={36} /></div>}

        <div style={{ position:"absolute", bottom:0, left:0, right:0, padding:"0 11px 11px", zIndex:3 }}>
          <div style={{ fontSize:13, fontWeight:600, color:"#fff", fontFamily:"var(--f-ui)", lineHeight:1.25, display:"-webkit-box", WebkitLineClamp:2, WebkitBoxOrient:"vertical", overflow:"hidden" }}>
            {title}
          </div>
          <div style={{ display:"flex", alignItems:"center", gap:6, marginTop:4, fontSize:11, color:"rgba(255,255,255,.5)", fontFamily:"var(--f-mono)", whiteSpace:"nowrap", overflow:"hidden" }}>
            <span>{game.year}</span>
            {game.platform && <span style={{ overflow:"hidden", textOverflow:"ellipsis" }}>· {game.platform.split("(")[0].trim()}</span>}
          </div>
        </div>
      </div>
    </a>
  );
});

/* ── FEATURED CARD ────────────────────────────────────────── */
const FeaturedCard = ({ game, onClick }) => {
  const [e, setE] = useState(false);
  return (
    <a className="card" href={gameSlug(game)} style={{ textDecoration:"none", display:"block" }}
      onClick={ev => { if (!isPlainClick(ev)) return; ev.preventDefault(); onClick(game); }}>
      <div style={{ position:"relative", height:400 }}>
        {game.cover && !e
          ? <img src={game.cover} onError={() => setE(true)} alt={game.title} fetchPriority="high" decoding="async" style={{ width:"100%", height:"100%", objectFit:"cover" }} />
          : <div style={{ height:"100%", background:"#121017" }} />}

        <div style={{ position:"absolute", inset:0, background:"linear-gradient(to top,rgba(12,11,16,.97) 0%,rgba(12,11,16,.6) 36%,transparent 70%)" }} />

        <div className="card-play">
          <div className="play-btn" style={{ width:54, height:54, fontSize:18 }}>{game.videoId ? "▶" : "+"}</div>
        </div>

        <div style={{ position:"absolute", top:10, left:10, background:"var(--accent)", color:"#160800", borderRadius:4, padding:"3px 8px", fontSize:12, fontWeight:700, fontFamily:"var(--f-mono)" }}>1</div>
        {game.rating && <div style={{ position:"absolute", top:9, right:9, zIndex:3 }}><Ring value={game.rating} size={42} /></div>}

        <div style={{ position:"absolute", bottom:0, left:0, right:0, padding:"0 20px 22px", zIndex:3 }}>
          <div style={{ fontSize:12, color:"rgba(255,255,255,.55)", fontFamily:"var(--f-mono)", marginBottom:8 }}>
            {[game.year, game.platform?.split("(")[0]?.trim(), ...(game.tags || []).slice(0, 2)].filter(Boolean).join("  ·  ")}
          </div>
          <div style={{ fontSize:28, fontWeight:800, color:"#fff", fontFamily:"var(--f-display)", lineHeight:1.05, letterSpacing:"-.4px" }}>{game.title}</div>
        </div>
      </div>
    </a>
  );
};

/* ── AUTH MODAL ───────────────────────────────────────────── */
/* ── MONTHLY E-MAIL CONSENT ─────────────────────────────────
   Stored in newsletter_consent (private table, own row only). Dates are set by the
   database, never by the browser. */
const NEWSLETTER_VERSION = "v1";
const NL_OAUTH_KEY = "jl_nl_oauth";
// Google/Discord leave the site: keep the box's value until the person comes back.
const rememberOAuthNewsletter = (mode, optIn) => {
  try {
    if (mode === "signup") localStorage.setItem(NL_OAUTH_KEY, JSON.stringify({ optIn: !!optIn, at: Date.now() }));
    else localStorage.removeItem(NL_OAUTH_KEY);
  } catch { /* private mode: the banner will ask later */ }
};
const takeOAuthNewsletter = () => {
  try {
    const raw = localStorage.getItem(NL_OAUTH_KEY);
    localStorage.removeItem(NL_OAUTH_KEY);
    const v = raw ? JSON.parse(raw) : null;
    return v && typeof v.at === "number" && Date.now() - v.at < 30 * 60 * 1000 ? v : null;
  } catch { return null; }
};
const frLongDate = iso => { try { return new Date(iso).toLocaleDateString("fr-FR", { day:"numeric", month:"long", year:"numeric", timeZone:"Europe/Paris" }); } catch { return ""; } };

const NewsletterCheckbox = ({ checked, onChange }) => (
  <label style={{ display:"flex", alignItems:"flex-start", gap:10, marginTop:12, cursor:"pointer", fontSize:13, lineHeight:1.45, color:"var(--c-text-2)", fontFamily:"var(--f-body)" }}>
    <input type="checkbox" checked={checked} onChange={e => onChange(e.target.checked)}
      style={{ width:17, height:17, marginTop:1, flexShrink:0, accentColor:"#ff6b35", cursor:"pointer" }} />
    <span>Je veux recevoir <b style={{ color:"var(--c-text)", fontWeight:600 }}>un mail par mois</b> avec mes jeux du mois et les sorties à venir. Désinscription en un clic.</span>
  </label>
);

const NewsletterBanner = ({ onAnswer }) => (
  <div role="dialog" aria-label="Mail mensuel" className="nl-banner">
    <button onClick={() => onAnswer(false)} aria-label="Fermer" className="nl-x">×</button>
    <div style={{ fontFamily:"var(--f-display)", fontWeight:800, fontSize:16, color:"#fff", marginBottom:6, paddingRight:22 }}>Un mail par mois, ça te dit ?</div>
    <div style={{ fontSize:13, lineHeight:1.55, color:"var(--c-text-2)", marginBottom:14 }}>Le récap de tes jeux du mois et les sorties à venir, le premier samedi du mois. Désinscription en un clic, et tu peux changer d’avis dans ton profil.</div>
    <div style={{ display:"flex", gap:8, flexWrap:"wrap" }}>
      <button className="btn" onClick={() => onAnswer(true)} style={{ padding:"9px 16px", fontSize:13 }}>Oui, je veux</button>
      <button onClick={() => onAnswer(false)} className="nl-no">Non merci</button>
    </div>
  </div>
);

const AuthModal = ({ onClose, onSuccess, onSignedUp, t, initialMode = "login" }) => {
  const [mode, setMode]         = useState(initialMode === "signup" ? "signup" : "login");
  const [email, setEmail]       = useState("");
  const [pw, setPw]             = useState("");
  const [username, setUsername] = useState("");
  const [loading, setLoading]   = useState(false);
  const [err, setErr]           = useState("");
  const [ok, setOk]             = useState("");
  const [forgotMode, setForgotMode] = useState(false);
  const [captchaToken, setCaptchaToken] = useState("");
  const [newsletter, setNewsletter] = useState(false);
  const turnstileRef = useRef(null);
  const turnstileIdRef = useRef(null);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const sitekey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;
    if (!sitekey) return;
    const render = () => {
      if (!window.turnstile || !turnstileRef.current) return;
      try {
        if (turnstileIdRef.current) window.turnstile.remove(turnstileIdRef.current);
        turnstileIdRef.current = window.turnstile.render(turnstileRef.current, {
          sitekey,
          theme: "dark",
          callback: token => setCaptchaToken(token),
          "expired-callback": () => setCaptchaToken(""),
          "error-callback": () => setCaptchaToken(""),
        });
      } catch(e) { console.error("Turnstile render error:", e); }
    };
    if (!window.turnstile) {
      if (!document.querySelector('script[src*="turnstile"]')) {
        const s = document.createElement("script");
        s.src = "https://challenges.cloudflare.com/turnstile/v0/api.js";
        s.async = true; s.defer = true;
        s.onload = render;
        document.head.appendChild(s);
      } else {
        const intervalId = setInterval(() => { if (window.turnstile) { clearInterval(intervalId); render(); } }, 100);
        return () => { clearInterval(intervalId); if (turnstileIdRef.current && window.turnstile) { window.turnstile.remove(turnstileIdRef.current); turnstileIdRef.current = null; } };
      }
    } else { render(); }
    return () => { if (turnstileIdRef.current && window.turnstile) { window.turnstile.remove(turnstileIdRef.current); turnstileIdRef.current = null; } };
  }, [mode, forgotMode]);

  // A Turnstile token is single-use: Supabase checks it, so get a fresh one after each try.
  const needsCaptcha = !!process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;
  const resetCaptcha = () => {
    setCaptchaToken("");
    try { if (turnstileIdRef.current && window.turnstile) window.turnstile.reset(turnstileIdRef.current); } catch {}
  };
  const authError = e => {
    const m = e?.message || "";
    if (m === "Invalid login credentials") return t("badCreds");
    if (/captcha/i.test(m)) return "La vérification anti-robot a échoué, réessaie.";
    return m;
  };

  const submit = async () => {
    if (!email || !pw) { setErr(t("fillFields")); return; }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { setErr(t("invalidEmail")); return; }
    if (pw.length < 6) { setErr(t("pwShort")); return; }
    if (needsCaptcha && !captchaToken) { setErr("Coche la case anti-robot pour continuer."); return; }
    setLoading(true); setErr(""); setOk("");
    const captcha = captchaToken || undefined;
    try {
      if (mode === "login") {
        const { data, error } = await supabase.auth.signInWithPassword({ email, password: pw, options: { captchaToken: captcha } });
        if (error) throw error;
        onSuccess(data.user); onClose();
      } else {
        const uname = username.trim() || email.split("@")[0];
        const { data, error } = await supabase.auth.signUp({
          email, password: pw,
          options: { data: { username: uname, newsletter_opt_in: newsletter, newsletter_version: NEWSLETTER_VERSION, ...(readRef() ? { ref: readRef() } : {}) }, emailRedirectTo: "https://joystick-log.com", captchaToken: captcha },
        });
        if (error) throw error;
        if (data.user) await supabase.from("profiles").upsert({ id: data.user.id, username: uname });
        onSignedUp?.();
        setOk(t("accountCreated"));
      }
    } catch (e) {
      setErr(authError(e));
    }
    resetCaptcha();
    setLoading(false);
  };

  const sendResetLink = async () => {
    if (!email) { setErr(t("fillFields")); return; }
    if (needsCaptcha && !captchaToken) { setErr("Coche la case anti-robot pour continuer."); return; }
    setLoading(true); setErr(""); setOk("");
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(email, {
        redirectTo: "https://joystick-log.com",
        captchaToken: captchaToken || undefined,
      });
      if (error) throw error;
      setOk(t("forgotSent"));
    } catch (e) { setErr(authError(e)); }
    resetCaptcha();
    setLoading(false);
  };

  return (
    <div onClick={onClose} style={{ position:"fixed", inset:0, zIndex:9999, background:"rgba(6,5,9,.86)", display:"flex", alignItems:"center", justifyContent:"center", padding:20, animation:"fadeIn .2s" }}>
      <div onClick={e => e.stopPropagation()} style={{ width:"100%", maxWidth:420, borderRadius:22, background:"var(--c-modal)", border:"1px solid var(--c-border)", overflow:"hidden", animation:"scaleIn .28s cubic-bezier(.34,1.3,.64,1)", boxShadow:"0 60px 120px rgba(0,0,0,.7), 0 0 80px rgba(255,107,53,.06)" }}>
        <div style={{ height:3, background:"#ff6b35" }} />
        <div style={{ padding:"26px 26px 30px" }}>
          <div style={{ display:"flex", justifyContent:"space-between", alignItems:"flex-start", marginBottom:22 }}>
            <div>
              <h2 style={{ fontFamily:"var(--f-display)", fontWeight:800, fontSize:21, color:"var(--c-text)", marginBottom:3 }}>
                {forgotMode ? t("forgotTitle") : mode === "login" ? t("welcomeBack") : t("welcomeNew")}
              </h2>
              <p style={{ color:"var(--c-text-3)", fontSize:13 }}>
                {forgotMode ? t("forgotDesc") : mode === "login" ? t("accessCollection") : t("welcomeNewDesc")}
              </p>
            </div>
            <button onClick={onClose} style={{ background:"var(--c-el)", border:"none", borderRadius:8, width:32, height:32, display:"flex", alignItems:"center", justifyContent:"center", color:"var(--c-text-3)", cursor:"pointer" }}>✕</button>
          </div>

          {!forgotMode && (
            <div style={{ display:"flex", gap:5, marginBottom:18, background:"var(--c-el)", borderRadius:10, padding:4 }}>
              {[["login",t("loginTab")],["signup",t("signupTab")]].map(([m,l]) => (
                <button key={m} onClick={() => { setMode(m); setErr(""); setOk(""); }}
                  style={{ flex:1, background:mode===m?"rgba(255,107,53,.13)":"transparent", color:mode===m?"#ffd166":"var(--c-text-3)", border:mode===m?"1px solid rgba(255,107,53,.28)":"1px solid transparent", borderRadius:7, padding:"8px", fontSize:13, fontFamily:"var(--f-display)", fontWeight:700, cursor:"pointer", transition:"all .15s" }}>{l}</button>
              ))}
            </div>
          )}

          <div style={{ display:"flex", flexDirection:"column", gap:9 }}>
            {!forgotMode && mode === "signup" && (
              <input id="signup-username" name="username" autoComplete="username" className="inp" placeholder={t("usernamePlaceholder")} value={username} onChange={e => setUsername(e.target.value)} />
            )}
            <input id="auth-email" name="email" autoComplete="email" className="inp" type="email" placeholder="Email" value={email}
              onChange={e => setEmail(e.target.value)}
              onKeyDown={e => e.key==="Enter" && (forgotMode ? sendResetLink() : submit())} />
            {!forgotMode && (
              <>
                <input id="auth-password" name="password" autoComplete={mode==="login"?"current-password":"new-password"} className="inp" type="password" placeholder={t("passwordPlaceholder")} value={pw}
                  onChange={e => setPw(e.target.value)}
                  onKeyDown={e => e.key==="Enter" && submit()} />
                {mode === "login" && (
                  <button onClick={() => { setForgotMode(true); setErr(""); setOk(""); }}
                    style={{ background:"none", border:"none", color:"rgba(255,107,53,.6)", cursor:"pointer", fontSize:12, fontFamily:"var(--f-ui)", fontWeight:600, textAlign:"left", padding:0, transition:"color .15s" }}
                    onMouseEnter={e=>e.currentTarget.style.color="#ff6b35"}
                    onMouseLeave={e=>e.currentTarget.style.color="rgba(255,107,53,.6)"}>
                    {t("forgotPw")}
                  </button>
                )}
              </>
            )}
          </div>

          {!forgotMode && mode === "signup" && <NewsletterCheckbox checked={newsletter} onChange={setNewsletter} />}
          <div ref={turnstileRef} style={{ marginTop:10, minHeight: needsCaptcha ? 65 : 0 }} />

          {err && <div style={{ color:"#ff6b6b", fontSize:13, marginTop:10, padding:"9px 12px", background:"rgba(255,77,77,.07)", borderRadius:8, border:"1px solid rgba(255,77,77,.14)" }}>{err}</div>}
          {ok  && <div style={{ color:"#4ade80", fontSize:13, marginTop:10, padding:"9px 12px", background:"rgba(74,222,128,.07)", borderRadius:8, border:"1px solid rgba(74,222,128,.18)" }}>{ok}</div>}

          {forgotMode ? (
            <div style={{ display:"flex", flexDirection:"column", gap:8, marginTop:16 }}>
              {!ok && (
                <button className="btn" onClick={sendResetLink} disabled={loading} style={{ width:"100%", display:"flex", alignItems:"center", justifyContent:"center", gap:8 }}>
                  {loading && <div className="spin" style={{ width:15, height:15, borderWidth:2 }} />}
                  {loading ? "…" : t("sendLink")}
                </button>
              )}
              <button onClick={() => { setForgotMode(false); setErr(""); setOk(""); }}
                style={{ background:"none", border:"none", color:"rgba(255,255,255,.28)", cursor:"pointer", fontSize:13, fontFamily:"var(--f-ui)", fontWeight:600, padding:"6px 0", transition:"color .15s", textAlign:"left" }}
                onMouseEnter={e=>e.currentTarget.style.color="rgba(255,255,255,.65)"}
                onMouseLeave={e=>e.currentTarget.style.color="rgba(255,255,255,.28)"}>
                {t("backToLogin")}
              </button>
            </div>
          ) : (
            <>
              {!ok && <button className="btn" onClick={submit} disabled={loading} style={{ marginTop:16, width:"100%", display:"flex", alignItems:"center", justifyContent:"center", gap:8 }}>
                {loading && <div className="spin" style={{ width:15, height:15, borderWidth:2 }} />}
                {loading ? "…" : mode === "login" ? t("loginSubmit") : t("signupSubmit")}
              </button>}

              <div style={{ display:"flex", alignItems:"center", gap:10, margin:"14px 0 2px" }}>
                <div style={{ flex:1, height:1, background:"var(--c-border)" }} />
                <span style={{ fontSize:11, color:"var(--c-text-3)", fontFamily:"var(--f-ui)", fontWeight:600, letterSpacing:1 }}>OU</span>
                <div style={{ flex:1, height:1, background:"var(--c-border)" }} />
              </div>

              <div style={{ display:"flex", flexDirection:"column", gap:8, marginTop:2 }}>
                <button onClick={() => { rememberOAuthNewsletter(mode, newsletter); supabase.auth.signInWithOAuth({ provider:"google", options:{ redirectTo: typeof window !== "undefined" ? window.location.origin : "" } }); }}
                  style={{ display:"flex", alignItems:"center", justifyContent:"center", gap:10, width:"100%", padding:"11px 16px", background:"var(--c-el)", border:"1px solid var(--c-border)", borderRadius:10, color:"var(--c-text)", fontSize:14, fontFamily:"var(--f-ui)", fontWeight:600, cursor:"pointer", transition:"all .15s" }}
                  onMouseEnter={e=>e.currentTarget.style.borderColor="#ff6b35"}
                  onMouseLeave={e=>e.currentTarget.style.borderColor="var(--c-border)"}>
                  <svg width="18" height="18" viewBox="0 0 48 48"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.08 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.18 1.48-4.97 2.29-8.16 2.29-6.26 0-11.57-3.59-13.46-8.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/></svg>
                  Continuer avec Google
                </button>

                <button onClick={() => { rememberOAuthNewsletter(mode, newsletter); supabase.auth.signInWithOAuth({ provider:"discord", options:{ redirectTo: typeof window !== "undefined" ? window.location.origin : "" } }); }}
                  style={{ display:"flex", alignItems:"center", justifyContent:"center", gap:10, width:"100%", padding:"11px 16px", background:"var(--c-el)", border:"1px solid var(--c-border)", borderRadius:10, color:"var(--c-text)", fontSize:14, fontFamily:"var(--f-ui)", fontWeight:600, cursor:"pointer", transition:"all .15s" }}
                  onMouseEnter={e=>e.currentTarget.style.borderColor="#5865F2"}
                  onMouseLeave={e=>e.currentTarget.style.borderColor="var(--c-border)"}>
                  <svg width="18" height="14" viewBox="0 0 71 55" fill="none"><path d="M60.1 4.9A58.6 58.6 0 0 0 45.7.4a40.8 40.8 0 0 0-1.8 3.7 54.2 54.2 0 0 0-16.2 0A40.5 40.5 0 0 0 25.9.4 58.5 58.5 0 0 0 11.4 4.9C1.6 19.4-1 33.5.3 47.4a59 59 0 0 0 18 9.1 44.5 44.5 0 0 0 3.8-6.2 38.4 38.4 0 0 1-6-2.9l1.5-1.1a42.2 42.2 0 0 0 36 0l1.5 1.1a38.3 38.3 0 0 1-6 2.9 44.4 44.4 0 0 0 3.8 6.2 58.8 58.8 0 0 0 18-9.1c1.5-15.6-2.6-29.6-10.8-42.4ZM23.7 39c-3.5 0-6.4-3.2-6.4-7.1s2.8-7.2 6.4-7.2 6.5 3.2 6.4 7.2c0 3.9-2.9 7.1-6.4 7.1Zm23.5 0c-3.5 0-6.4-3.2-6.4-7.1s2.8-7.2 6.4-7.2 6.5 3.2 6.4 7.2c0 3.9-2.8 7.1-6.4 7.1Z" fill="#5865F2"/></svg>
                  Continuer avec Discord
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};

/* ── RESET PASSWORD MODAL ─────────────────────────────────── */
const ResetPasswordModal = ({ onClose, t }) => {
  const [pw, setPw]   = useState("");
  const [pw2, setPw2] = useState("");
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState("");
  const [ok, setOk]   = useState(false);

  const submit = async () => {
    if (pw.length < 6) { setErr(t("pwShort")); return; }
    if (pw !== pw2)    { setErr(t("resetPwMismatch")); return; }
    setLoading(true); setErr("");
    const { error } = await supabase.auth.updateUser({ password: pw });
    if (error) { setErr(error.message); setLoading(false); return; }
    setOk(true);
    setTimeout(() => onClose(), 2200);
    setLoading(false);
  };

  return (
    <div style={{ position:"fixed", inset:0, zIndex:9999, background:"rgba(6,5,9,.86)", display:"flex", alignItems:"center", justifyContent:"center", padding:20, animation:"fadeIn .2s" }}>
      <div style={{ width:"100%", maxWidth:420, borderRadius:22, background:"rgba(9,7,7,.98)", border:"1px solid rgba(255,255,255,.07)", overflow:"hidden", animation:"scaleIn .28s cubic-bezier(.34,1.3,.64,1)", boxShadow:"0 60px 120px rgba(0,0,0,.9)" }}>
        <div style={{ height:3, background:"#ff6b35" }} />
        <div style={{ padding:"26px 26px 30px" }}>
          <h2 style={{ fontFamily:"var(--f-display)", fontWeight:800, fontSize:21, color:"#fff", marginBottom:6 }}>{t("resetPwTitle")}</h2>
          <p style={{ color:"rgba(255,255,255,.28)", fontSize:13, marginBottom:22 }}>{t("resetPwDesc")}</p>
          {ok ? (
            <div style={{ textAlign:"center", padding:"20px 0" }}>
              <div style={{ width:52, height:52, borderRadius:14, background:"rgba(74,222,128,.1)", border:"1px solid rgba(74,222,128,.25)", display:"flex", alignItems:"center", justifyContent:"center", fontSize:24, margin:"0 auto 14px" }}>✓</div>
              <div style={{ color:"#4ade80", fontFamily:"var(--f-ui)", fontWeight:700, fontSize:15 }}>{t("resetPwDone")}</div>
            </div>
          ) : (
            <div style={{ display:"flex", flexDirection:"column", gap:9 }}>
              <input className="inp" type="password" placeholder={t("passwordPlaceholder")} value={pw} onChange={e => setPw(e.target.value)} />
              <input className="inp" type="password" placeholder={t("resetPwConfirm")} value={pw2} onChange={e => setPw2(e.target.value)} onKeyDown={e => e.key==="Enter" && submit()} />
              {err && <div style={{ color:"#ff6b6b", fontSize:13, padding:"9px 12px", background:"rgba(255,77,77,.07)", borderRadius:8, border:"1px solid rgba(255,77,77,.14)" }}>{err}</div>}
              <button className="btn" onClick={submit} disabled={loading} style={{ marginTop:4, width:"100%", display:"flex", alignItems:"center", justifyContent:"center", gap:8 }}>
                {loading && <div className="spin" style={{ width:15, height:15, borderWidth:2 }} />}
                {loading ? "…" : t("savePw")}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

/* ── REVIEW CARD (with collapsible replies) ───────────────── */
const ReviewCard = ({ rv, pioneer = false, col, initials, rxCounts, myRx, rvReplies, isReplying, replyText, liked, likeCount, onUserClick, onLike, onReact, onReplyToggle, onReplyChange, onReplySubmit, onReplyCancel, onEditSave, user, onAuthRequired, t }) => {
  const [showReplies, setShowReplies] = useState(false);
  const [editing, setEditing] = useState(false);
  const [editText, setEditText] = useState(rv.comment || "");
  const [editSaving, setEditSaving] = useState(false);
  const isOwn = user?.id === rv.user_id;

  const saveEdit = async () => {
    const clean = (editText || "").replace(/[<>]/g, "").trim().slice(0, 2000);
    if (clean === (rv.comment || "")) { setEditing(false); return; }
    setEditSaving(true);
    try { await onEditSave(rv.user_id, clean); } catch(e) { console.error("saveEdit:", e); }
    setEditSaving(false);
    setEditing(false);
  };

  return (
    <div style={{ background:"rgba(255,255,255,.02)", border:"1px solid rgba(255,255,255,.055)", borderRadius:16, padding:"16px 18px", transition:"border-color .2s" }}>
      {/* Header */}
      <div style={{ display:"flex", alignItems:"center", gap:12, marginBottom:rv.comment?12:10 }}>
        <div onClick={()=>rv.user_display && onUserClick(rv.user_display)}
          onMouseDown={ev=>{ if(ev.button===1&&rv.user_display){ ev.preventDefault(); window.open(`${window.location.origin}?user=${encodeURIComponent(rv.user_display)}`,'_blank'); } }}
          style={{ width:38, height:38, borderRadius:11, background:col, display:"flex", alignItems:"center", justifyContent:"center", fontFamily:"var(--f-display)", fontWeight:800, fontSize:13, color:"#0a0600", flexShrink:0, cursor:rv.user_display?"pointer":"default", transition:"opacity .15s" }}
          onMouseEnter={e=>{if(rv.user_display)e.currentTarget.style.opacity=".75";}}
          onMouseLeave={e=>{e.currentTarget.style.opacity="1";}}>
          {initials}
        </div>
        <div style={{ flex:1, minWidth:0 }}>
          <div style={{ display:"flex", alignItems:"center", gap:8, flexWrap:"wrap" }}>
            <span onClick={()=>rv.user_display && onUserClick(rv.user_display)} style={{ fontFamily:"var(--f-ui)", fontWeight:700, fontSize:13, color:"rgba(255,255,255,.72)", cursor:rv.user_display?"pointer":"default" }}
              onMouseEnter={e=>{if(rv.user_display)e.currentTarget.style.color="var(--accent-2)";}}
              onMouseLeave={e=>{e.currentTarget.style.color="rgba(255,255,255,.72)";}}>
              {rv.user_display || t("member")}
            </span>
            <span style={{ background:`${col}18`, border:`1px solid ${col}40`, borderRadius:6, padding:"1px 9px", fontSize:11, color:col, fontFamily:"var(--f-display)", fontWeight:800 }}>{rv.rating}/10</span>
            <span style={{ fontSize:11, color:"rgba(255,255,255,.18)", fontFamily:"var(--f-body)" }}>{RATING_LABELS[rv.rating]}</span>
            {pioneer && <PioneerBadge />}
          </div>
        </div>
        {isOwn && !editing && (
          <button onClick={()=>{ setEditText(rv.comment||""); setEditing(true); }}
            style={{ background:"rgba(255,255,255,.04)", border:"1px solid rgba(255,255,255,.07)", borderRadius:8, padding:"4px 10px", cursor:"pointer", fontSize:11, color:"rgba(255,255,255,.3)", fontFamily:"var(--f-ui)", fontWeight:600, flexShrink:0, transition:"all .15s" }}
            onMouseEnter={e=>{e.currentTarget.style.color="#ff6b35";e.currentTarget.style.borderColor="rgba(255,107,53,.3)";}}
            onMouseLeave={e=>{e.currentTarget.style.color="rgba(255,255,255,.3)";e.currentTarget.style.borderColor="rgba(255,255,255,.07)";}}>
            Modifier
          </button>
        )}
      </div>
      {/* Comment / Edit mode */}
      {editing ? (
        <div style={{ paddingLeft:50, marginBottom:12 }}>
          <textarea value={editText} onChange={e=>setEditText(e.target.value)} maxLength={2000} rows={3}
            style={{ width:"100%", background:"rgba(255,255,255,.05)", border:"1px solid rgba(255,107,53,.35)", borderRadius:10, color:"#fff", padding:"10px 12px", fontSize:13, fontFamily:"var(--f-body)", outline:"none", resize:"vertical", boxSizing:"border-box" }}
            autoFocus />
          <div style={{ display:"flex", gap:8, marginTop:6 }}>
            <button onClick={saveEdit} disabled={editSaving}
              style={{ background:"rgba(255,107,53,.15)", border:"1px solid rgba(255,107,53,.35)", borderRadius:8, color:"#ff6b35", cursor:"pointer", padding:"6px 16px", fontFamily:"var(--f-ui)", fontWeight:700, fontSize:12 }}>
              {editSaving ? "…" : "Sauvegarder"}
            </button>
            <button onClick={()=>setEditing(false)}
              style={{ background:"rgba(255,255,255,.04)", border:"1px solid rgba(255,255,255,.08)", borderRadius:8, color:"rgba(255,255,255,.35)", cursor:"pointer", padding:"6px 14px", fontSize:12 }}>
              Annuler
            </button>
          </div>
        </div>
      ) : rv.comment ? (
        <p style={{ color:"rgba(255,255,255,.48)", fontSize:13, lineHeight:1.75, fontFamily:"var(--f-body)", fontStyle:"italic", margin:"0 0 12px", paddingLeft:50 }}>“{rv.comment}”</p>
      ) : null}
      {/* Actions bar */}
      <div style={{ display:"flex", gap:6, flexWrap:"wrap", paddingLeft:50, alignItems:"center" }}>
        <button onClick={() => onLike(rv.user_id)}
          style={{ background: liked ? "rgba(239,68,68,.14)" : "rgba(255,255,255,.03)", border:`1px solid ${liked ? "rgba(239,68,68,.45)" : "rgba(255,255,255,.07)"}`, borderRadius:20, padding:"4px 12px", cursor:"pointer", fontSize:13, display:"flex", alignItems:"center", gap:5, transition:"all .18s", lineHeight:1, color: liked ? "#ef4444" : "rgba(255,255,255,.35)", fontFamily:"var(--f-ui)", fontWeight:700 }}>
          <svg width="14" height="14" viewBox="0 0 24 24" fill={liked ? "currentColor" : "none"} stroke="currentColor" strokeWidth="2" strokeLinejoin="round"><path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1-1.1a5.5 5.5 0 0 0-7.8 7.8l1 1.1L12 21l7.8-7.5 1-1.1a5.5 5.5 0 0 0 0-7.8z"/></svg>
          {likeCount > 0 && <span style={{ fontSize:12 }}>{likeCount}</span>}
        </button>
        <div style={{ width:1, height:18, background:"rgba(255,255,255,.07)", flexShrink:0 }} />
        {REVIEW_EMOJIS.map(emoji => {
          const count = rxCounts[emoji] || 0;
          const active = myRx.includes(emoji);
          return (
            <button key={emoji} onClick={() => onReact(rv.user_id, emoji)}
              style={{ background: active ? "rgba(255,107,53,.14)" : "rgba(255,255,255,.03)", border:`1px solid ${active ? "rgba(255,107,53,.35)" : "rgba(255,255,255,.07)"}`, borderRadius:20, padding:"4px 10px", cursor:"pointer", fontSize:14, display:"flex", alignItems:"center", gap:5, transition:"all .18s", lineHeight:1 }}>
              {emoji}
              {count > 0 && <span style={{ fontSize:11, fontFamily:"var(--f-ui)", fontWeight:700, color: active ? "#ff6b35" : "rgba(255,255,255,.35)" }}>{count}</span>}
            </button>
          );
        })}
        <div style={{ width:1, height:18, background:"rgba(255,255,255,.07)", flexShrink:0 }} />
        {!isOwn && (
          <button onClick={onReplyToggle}
            style={{ background:"rgba(255,255,255,.03)", border:"1px solid rgba(255,255,255,.07)", borderRadius:20, padding:"4px 12px", cursor:"pointer", fontSize:12, color:"rgba(255,255,255,.4)", fontFamily:"var(--f-ui)", fontWeight:600, transition:"all .18s" }}
            onMouseEnter={e=>{e.currentTarget.style.color="#ff6b35";e.currentTarget.style.borderColor="rgba(255,107,53,.3)";}}
            onMouseLeave={e=>{e.currentTarget.style.color="rgba(255,255,255,.4)";e.currentTarget.style.borderColor="rgba(255,255,255,.07)";}}>
            ↩ Répondre
          </button>
        )}
      </div>
      {/* Reply input */}
      {isReplying && (
        <div style={{ marginTop:10, paddingLeft:50, display:"flex", gap:8 }}>
          <input value={replyText} onChange={e=>onReplyChange(e.target.value)}
            onKeyDown={e=>{ if(e.key==="Enter"&&!e.shiftKey){ e.preventDefault(); onReplySubmit(); } if(e.key==="Escape") onReplyCancel(); }}
            placeholder="Votre réponse… (max 500 car.)" maxLength={500}
            style={{ flex:1, background:"rgba(255,255,255,.05)", border:"1px solid rgba(255,107,53,.3)", borderRadius:10, color:"#fff", padding:"8px 12px", fontSize:13, fontFamily:"var(--f-ui)", outline:"none" }}
            autoFocus />
          <button onClick={onReplySubmit} style={{ background:"rgba(255,107,53,.15)", border:"1px solid rgba(255,107,53,.35)", borderRadius:10, color:"#ff6b35", cursor:"pointer", padding:"0 14px", fontFamily:"var(--f-ui)", fontWeight:700, fontSize:13 }}>↵</button>
          <button onClick={onReplyCancel} style={{ background:"rgba(255,255,255,.04)", border:"1px solid rgba(255,255,255,.08)", borderRadius:10, color:"rgba(255,255,255,.35)", cursor:"pointer", padding:"0 12px", fontSize:13 }}>✕</button>
        </div>
      )}
      {/* Collapsible replies */}
      {rvReplies.length > 0 && (
        <div style={{ paddingLeft:50, marginTop:10 }}>
          <button onClick={()=>setShowReplies(v=>!v)}
            style={{ background:"none", border:"none", color:"rgba(255,107,53,.7)", cursor:"pointer", fontSize:12, fontFamily:"var(--f-ui)", fontWeight:700, padding:0, transition:"color .15s" }}
            onMouseEnter={e=>e.currentTarget.style.color="#ff6b35"}
            onMouseLeave={e=>e.currentTarget.style.color="rgba(255,107,53,.7)"}>
            {showReplies ? "▲ Masquer" : `▼ Voir les réponses (${rvReplies.length})`}
          </button>
          {showReplies && (
            <div style={{ display:"flex", flexDirection:"column", gap:8, marginTop:8, borderLeft:"2px solid rgba(255,107,53,.15)", paddingLeft:12 }}>
              {rvReplies.map((rep,i) => (
                <div key={i} style={{ display:"flex", gap:8, alignItems:"flex-start" }}>
                  <div onClick={()=>rep.user_display && onUserClick(rep.user_display)}
                    style={{ width:26, height:26, borderRadius:8, background:"rgba(255,107,53,.18)", display:"flex", alignItems:"center", justifyContent:"center", fontSize:10, fontFamily:"var(--f-display)", fontWeight:800, color:"#ff6b35", flexShrink:0, cursor:rep.user_display?"pointer":"default" }}>
                    {rep.user_display?.slice(0,2).toUpperCase()||"?"}
                  </div>
                  <div>
                    <span onClick={()=>rep.user_display && onUserClick(rep.user_display)} style={{ fontSize:12, fontFamily:"var(--f-ui)", fontWeight:700, color:"rgba(255,255,255,.6)", cursor:rep.user_display?"pointer":"default", marginRight:8 }}
                      onMouseEnter={e=>{if(rep.user_display)e.currentTarget.style.color="var(--accent-2)";}}
                      onMouseLeave={e=>{e.currentTarget.style.color="rgba(255,255,255,.6)";}}>
                      {rep.user_display || t("member")}
                    </span>
                    <span style={{ fontSize:13, color:"rgba(255,255,255,.45)", fontFamily:"var(--f-body)" }}>{rep.content}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

/* ── CINEMATIC GAME PAGE ──────────────────────────────────── */
/* ── SCREENSHOT LIGHTBOX ─────────────────────────────────── */
const Lightbox = ({ shots, index, onIndex, onClose, title }) => {
  const n = shots.length;
  const startX = useRef(null);
  useEffect(() => {
    const onKey = e => {
      if (e.key === "Escape") { e.stopPropagation(); onClose(); }
      else if (e.key === "ArrowRight") onIndex((index + 1) % n);
      else if (e.key === "ArrowLeft") onIndex((index - 1 + n) % n);
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [index, n, onClose, onIndex]);
  return (
    <div className="lb" role="dialog" aria-modal="true" aria-label={`Captures de ${title}`}
      onClick={e => { if (e.target === e.currentTarget) onClose(); }}
      onPointerDown={e => { startX.current = e.clientX; }}
      onPointerUp={e => {
        if (startX.current == null) return;
        const dx = e.clientX - startX.current; startX.current = null;
        if (Math.abs(dx) > 60) onIndex((index + (dx < 0 ? 1 : -1) + n) % n);
      }}>
      <img key={shots[index]} src={igdbImg(shots[index], "t_1080p")} alt={`${title}, capture ${index + 1}`} className="lb-img" />
      <button className="lb-btn lb-close" onClick={onClose} aria-label="Fermer">✕</button>
      {n > 1 && <>
        <button className="lb-btn lb-prev" onClick={() => onIndex((index - 1 + n) % n)} aria-label="Précédente">‹</button>
        <button className="lb-btn lb-next" onClick={() => onIndex((index + 1) % n)} aria-label="Suivante">›</button>
      </>}
      <div className="lb-count">{index + 1} / {n}</div>
    </div>
  );
};

const GamePage = ({ game, onClose, onNavigate, user, userRatings, setUserRatings, userStatus, setUserStatus, onAuthRequired, username, userLists, lang, onUserClick, t, scrollToReview }) => {
  const [myR, setMyR] = useState(userRatings?.[game.id]?.rating || 0);
  const [hovR, setHovR] = useState(0);
  const [txt, setTxt] = useState(userRatings?.[game.id]?.comment || "");
  const [saved, setSaved] = useState(!!(userRatings?.[game.id]));
  const [loading, setLoading] = useState(false);
  const [statusLoading, setStatusLoading] = useState(false);
  const [currentStatus, setCurrentStatus] = useState(userStatus?.[game.id] || null);
  const [bgLoaded, setBgLoaded] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [muted, setMuted] = useState(true);
  const [communityReviews, setCommunityReviews] = useState([]);
  const [firstRaterId, setFirstRaterId] = useState(null);
  const [reactions, setReactions] = useState({});
  const [myReactions, setMyReactions] = useState({});
  const [likes, setLikes] = useState({});
  const [myLikes, setMyLikes] = useState(new Set());
  const [replies, setReplies] = useState({});
  const [replyingTo, setReplyingTo] = useState(null);
  const [replyText, setReplyText] = useState("");
  const [dlcs, setDlcs] = useState([]);
  const [series, setSeries] = useState([]);
  const [editions, setEditions] = useState([]);
  const [showListMenu, setShowListMenu] = useState(false);
  const [addedToList, setAddedToList] = useState(null);
  const [showShareMenu, setShowShareMenu] = useState(false);
  const [linkCopied, setLinkCopied] = useState(false);
  const [translatedSummary, setTranslatedSummary] = useState(null);
  const [translating, setTranslating] = useState(false);

  const [fullGame, setFullGame] = useState(game);
  const g = fullGame;
  const [accent, setAccent] = useState(null);
  const [shotIdx, setShotIdx] = useState(null);
  useEffect(() => {
    let alive = true;
    const src = game.cover ? game.cover.replace(/t_(cover_big|thumb|720p|1080p)/, "t_cover_small") : null;
    extractAccent(src).then(c => { if (alive) setAccent(c); });
    return () => { alive = false; };
  }, [game.cover]);
  const heroArt = g.arts?.[0] || g.art || g.shots?.[0] || null;
  const reviewRef = useRef(null);

  // Scroll to the rating card. Runs again once the full game data has loaded (the layout
  // above the card can grow), unless the visitor has started scrolling on their own.
  const userScrolledRef = useRef(false);
  useEffect(() => {
    if (!scrollToReview) return;
    userScrolledRef.current = false;
    const stop = () => { userScrolledRef.current = true; };
    window.addEventListener("wheel", stop, { passive: true });
    window.addEventListener("touchmove", stop, { passive: true });
    window.addEventListener("keydown", stop);
    return () => {
      window.removeEventListener("wheel", stop);
      window.removeEventListener("touchmove", stop);
      window.removeEventListener("keydown", stop);
    };
  }, [scrollToReview]);
  useEffect(() => {
    if (!scrollToReview) return;
    const id = setTimeout(() => {
      if (!userScrolledRef.current) reviewRef.current?.scrollIntoView({ behavior:"smooth", block:"center" });
    }, 450);
    return () => clearTimeout(id);
  }, [scrollToReview, fullGame]);

  useEffect(() => {
    const isRawg = String(game.id).startsWith("rawg_");
    // Home/explore lists don't carry screenshots: fetch the full record unless we already have it.
    if (game.shots || (isRawg && game.summary)) { setFullGame(game); return; }
    const ctrl = new AbortController();
    const url = isRawg
      ? `/api/games?rawgId=${String(game.id).replace("rawg_", "")}`
      : `/api/games?id=${game.id}`;
    fetch(url, { signal: ctrl.signal })
      .then(r => r.json())
      .then(data => { if (data?.id) setFullGame(fg => ({ ...fg, ...formatGame(data) })); })
      .catch(e => { if (e.name !== 'AbortError') console.warn('fullGame fetch:', e); });
    return () => ctrl.abort();
  }, [game.id]);

  const DLC_LABELS = { 1:t("dlcDLC"), 2:t("dlcExpansion"), 4:t("dlcStandalone") };

  useEffect(() => {
    const ctrl = new AbortController();
    fetch(`/api/games/dlcs?id=${game.id}`, { signal: ctrl.signal })
      .then(r => r.json())
      .then(data => {
        if (data && !Array.isArray(data)) {
          setDlcs(data.dlcs || []);
          setSeries(data.series || []);
          setEditions(data.editions || []);
        }
      })
      .catch(e => { if (e.name !== 'AbortError') console.warn('DLC fetch error:', e); });
    return () => ctrl.abort();
  }, [game.id]);

  useEffect(() => {
    if (!fullGame.summary || lang === "en") { setTranslatedSummary(null); return; }
    const ctrl = new AbortController();
    setTranslating(true);
    setTranslatedSummary(null);
    fetch(`https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=${lang}&dt=t&q=${encodeURIComponent(fullGame.summary)}`, { signal: ctrl.signal })
      .then(r => r.json())
      .then(data => {
        const translated = (Array.isArray(data?.[0]) ? data[0] : []).map(s => s?.[0]).filter(Boolean).join("") || null;
        setTranslatedSummary(translated);
      })
      .catch(e => { if (e.name !== 'AbortError') console.warn('Translation error:', e); })
      .finally(() => setTranslating(false));
    return () => ctrl.abort();
  }, [fullGame.summary, lang]);

  const containsBanned = (text) => {
    const low = text.toLowerCase();
    return BANNED_WORDS.some(w => low.includes(w));
  };

  const submitReply = async (reviewerUserId) => {
    if (!user) { onAuthRequired(); return; }
    const clean = replyText.replace(/[<>]/g, "").trim().slice(0, 500);
    if (!clean) return;
    if (containsBanned(clean)) { setReplyText(""); return; }
    const display = (username || user.user_metadata?.username || user.email?.split("@")[0] || "").replace(/[<>]/g,"").slice(0,50);
    const { error } = await supabase.from("replies").insert({
      game_id: game.id, reviewer_user_id: reviewerUserId,
      user_id: user.id, user_display: display, content: clean,
    });
    if (!error) {
      setReplies(p => ({ ...p, [reviewerUserId]: [...(p[reviewerUserId]||[]), { user_id: user.id, user_display: display, content: clean, created_at: new Date().toISOString() }] }));
      setReplyingTo(null); setReplyText("");
      if (reviewerUserId !== user.id) {
        supabase.from("notifications").insert({
          user_id: reviewerUserId, type: "reply",
          from_user_id: user.id, from_user: display,
          game_id: String(game.id), game_title: game.title, game_cover: game.cover || null,
        }).then(() => {});
        sendEmailNotif({ type: "reply", to_user_id: reviewerUserId });
      }
    }
  };

  const editComment = async (reviewerUserId, newComment) => {
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const session = sessionData?.session;
      if (!session) return;
      const userDisplay = username || user?.user_metadata?.username || user?.email?.split("@")[0] || "";
      const rating = userRatings?.[game.id]?.rating || myR;
      if (!rating || rating < 1 || rating > 10) return;
      const res = await fetch("/api/ratings", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${session.access_token}` },
        body: JSON.stringify({ gameId: game.id, rating, comment: newComment, gameTitle: game.title, gameCover: game.cover, userDisplay }),
      });
      if (res.ok) {
        setCommunityReviews(p => p.map(r => r.user_id === reviewerUserId ? { ...r, comment: newComment } : r));
      }
    } catch(e) { console.error("editComment:", e); }
  };


  const sendEmailNotif = ({ type, to_user_id }) => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (!session) return;
      fetch("/api/notify-email", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${session.access_token}` },
        body: JSON.stringify({ type, to_user_id, game_id: String(game.id) }),
      }).catch(() => {});
    });
  };

  const fetchCommunity = async () => {
    // Four independent reads: run them together instead of one after the other.
    const [{ data }, { data: repData }, { data: rxData }, { data: likeData }, firstId] = await Promise.all([
      supabase.from("ratings").select("*").eq("game_id", game.id)
        .not("comment", "is", null).neq("comment", "")
        .order("created_at", { ascending: false }).limit(100),
      supabase.from("replies").select("*").eq("game_id", game.id).order("created_at", { ascending: true }).limit(500),
      supabase.from("reactions").select("*").eq("game_id", game.id).limit(2000),
      supabase.from("likes").select("*").eq("game_id", game.id).limit(2000),
      firstRaterOf(supabase, game.id).catch(() => null),
    ]);
    if (data) setCommunityReviews(data);
    setFirstRaterId(firstId);

    if (repData) {
      const r = {};
      repData.forEach(rep => {
        if (!r[rep.reviewer_user_id]) r[rep.reviewer_user_id] = [];
        r[rep.reviewer_user_id].push(rep);
      });
      setReplies(r);
    }

    if (rxData) {
      const r = {};
      rxData.forEach(rx => {
        if (!r[rx.reviewer_id]) r[rx.reviewer_id] = {};
        r[rx.reviewer_id][rx.emoji] = (r[rx.reviewer_id][rx.emoji] || 0) + 1;
      });
      setReactions(r);
      if (user) {
        const mine = {};
        rxData.filter(rx => rx.user_id === user.id).forEach(rx => {
          if (!mine[rx.reviewer_id]) mine[rx.reviewer_id] = [];
          mine[rx.reviewer_id].push(rx.emoji);
        });
        setMyReactions(mine);
      }
    }

    if (likeData) {
      const counts = {};
      likeData.forEach(l => { counts[l.reviewer_id] = (counts[l.reviewer_id] || 0) + 1; });
      setLikes(counts);
      if (user) setMyLikes(new Set(likeData.filter(l => l.user_id === user.id).map(l => l.reviewer_id)));
    }
  };

  const toggleLike = async (reviewerUserId) => {
    if (!user) { onAuthRequired(); return; }
    const liked = myLikes.has(reviewerUserId);
    if (liked) {
      const { error } = await supabase.from("likes").delete()
        .eq("user_id", user.id).eq("game_id", game.id).eq("reviewer_id", reviewerUserId);
      if (error) { console.error("unlike:", error); return; }
      setMyLikes(p => { const s = new Set(p); s.delete(reviewerUserId); return s; });
      setLikes(p => ({ ...p, [reviewerUserId]: Math.max(0, (p[reviewerUserId] || 1) - 1) }));
    } else {
      const { error } = await supabase.from("likes").upsert(
        { user_id: user.id, game_id: game.id, reviewer_id: reviewerUserId },
        { onConflict: "user_id,game_id,reviewer_id" }
      );
      if (error) { console.error("like:", error); return; }
      setMyLikes(p => new Set([...p, reviewerUserId]));
      setLikes(p => ({ ...p, [reviewerUserId]: (p[reviewerUserId] || 0) + 1 }));
      // Notification — don't notify yourself
      if (reviewerUserId !== user.id) {
        const fromDisplay = (username || user.user_metadata?.username || user.email?.split("@")[0] || "").slice(0,50);
        supabase.from("notifications").insert({
          user_id: reviewerUserId, type: "like",
          from_user_id: user.id, from_user: fromDisplay,
          game_id: String(game.id), game_title: game.title, game_cover: game.cover || null,
        }).then(() => {});
        sendEmailNotif({ type: "like", to_user_id: reviewerUserId });
      }
    }
  };

  useEffect(() => { fetchCommunity(); }, [game.id]);

  const addToList = async (listId, listName) => {
    if (!user) { onAuthRequired(); return; }
    await supabase.from("list_games").upsert(
      { list_id:listId, game_id:game.id, game_title:game.title, game_cover:game.cover },
      { onConflict:"list_id,game_id" }
    );
    setAddedToList(listName);
    setShowListMenu(false);
    setTimeout(() => setAddedToList(null), 2500);
  };

  const toggleReaction = async (reviewerUserId, emoji) => {
    if (!user) { onAuthRequired(); return; }
    const already = myReactions[reviewerUserId]?.includes(emoji);
    if (already) {
      await supabase.from("reactions").delete()
        .eq("user_id", user.id).eq("game_id", game.id)
        .eq("reviewer_id", reviewerUserId).eq("emoji", emoji);
      setMyReactions(p => ({ ...p, [reviewerUserId]: (p[reviewerUserId]||[]).filter(e=>e!==emoji) }));
      setReactions(p => ({ ...p, [reviewerUserId]: { ...p[reviewerUserId], [emoji]: Math.max(0,(p[reviewerUserId]?.[emoji]||1)-1) } }));
    } else {
      await supabase.from("reactions").upsert(
        { user_id:user.id, game_id:game.id, reviewer_id:reviewerUserId, emoji },
        { onConflict:"user_id,game_id,reviewer_id,emoji" }
      );
      setMyReactions(p => ({ ...p, [reviewerUserId]: [...(p[reviewerUserId]||[]), emoji] }));
      setReactions(p => ({ ...p, [reviewerUserId]: { ...p[reviewerUserId], [emoji]: (p[reviewerUserId]?.[emoji]||0)+1 } }));
    }
  };

  useEffect(() => {
    const esc = e => e.key === "Escape" && onClose();
    window.addEventListener("keydown", esc);
    document.body.style.overflow = "hidden";
    return () => { window.removeEventListener("keydown", esc); document.body.style.overflow = ""; };
  }, [onClose]);

  useEffect(() => {
    const timer = setTimeout(() => setBgLoaded(true), 100);
    return () => clearTimeout(timer);
  }, []);

  const handleScroll = e => setScrolled(e.target.scrollTop > 80);

  const setStatus = async (status) => {
    if (!user) { onAuthRequired(); return; }
    setStatusLoading(true);
    const prevStatus = currentStatus;
    const newStatus = currentStatus === status ? null : status;
    setCurrentStatus(newStatus);
    setUserStatus(p => ({ ...p, [game.id]: newStatus }));
    let err;
    if (newStatus) {
      ({ error: err } = await supabase.from("game_status").upsert({
        user_id: user.id, game_id: game.id, status: newStatus,
        game_title: game.title, game_cover: game.cover,
        game_platform: g.platform, game_year: String(g.year),
      }, { onConflict: "user_id,game_id" }));
    } else {
      ({ error: err } = await supabase.from("game_status").delete().eq("user_id", user.id).eq("game_id", game.id));
    }
    if (err) {
      console.error('setStatus error:', err);
      setCurrentStatus(prevStatus);
      setUserStatus(p => ({ ...p, [game.id]: prevStatus }));
    }
    setStatusLoading(false);
  };

  const publish = async () => {
    if (!user) { onAuthRequired(); return; }
    if (!myR || myR < 1 || myR > 10) return;
    setLoading(true);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session?.access_token) { setLoading(false); return; }
      const userDisplay = username || user.user_metadata?.username || user.email?.split("@")[0] || "";
      const res = await fetch("/api/ratings", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${session.access_token}` },
        body: JSON.stringify({ gameId: String(game.id), rating: myR, comment: txt, gameTitle: game.title, gameCover: game.cover, userDisplay }),
      });
      let result = {};
      try { result = await res.json(); } catch { /* non-JSON response */ }
      if (res.ok && result.ok) {
        const safeComment = txt.replace(/[<>]/g, "").trim().slice(0, 2000);
        setUserRatings(p => ({...p, [game.id]:{rating:myR, comment:safeComment}}));
        setSaved(true);
        fetchCommunity();
      } else if (res.status === 422) {
        alert("Votre commentaire contient des mots inappropriés.");
      } else {
        alert("Erreur lors de la sauvegarde. Réessayez.");
      }
    } catch(e) {
      console.error("publish error:", e);
      alert("Erreur réseau. Vérifiez votre connexion.");
    }
    setLoading(false);
  };

  return (
    <div className="gp-root" style={{ position:"fixed", inset:0, zIndex:999, background:"var(--c-bg)", overflowY:"auto", overscrollBehavior:"contain", animation:"fadeIn .2s ease", "--ga": accent || "var(--accent-2)" }} onScroll={handleScroll}>
      
      {shotIdx !== null && g.shots?.length > 0 && (
        <Lightbox shots={g.shots} index={shotIdx} onIndex={setShotIdx} onClose={() => setShotIdx(null)} title={game.title} />
      )}

      {/* Close button */}
      <button onClick={onClose} aria-label="Retour" title="Retour (Échap)" style={{ position:"fixed", top:14, left:16, zIndex:1001, background:"rgba(12,11,16,.8)", border:"1px solid rgba(255,255,255,.14)", borderRadius:8, height:36, padding:"0 12px 0 10px", display:"flex", alignItems:"center", gap:6, color:"rgba(255,255,255,.85)", cursor:"pointer", fontSize:13, fontWeight:600, fontFamily:"var(--f-ui)", transition:"background .15s" }}
        onMouseEnter={e => { e.currentTarget.style.background="rgba(40,38,46,.95)"; }}
        onMouseLeave={e => { e.currentTarget.style.background="rgba(12,11,16,.8)"; }}>
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="15 18 9 12 15 6"/></svg>
        Retour
      </button>

      {/* Sticky mini header */}
      <div style={{ position:"fixed", top:0, left:0, right:0, zIndex:1000, height:64, display:"flex", alignItems:"center", padding:"0 120px", background: scrolled ? "rgba(12,11,16,.96)" : "transparent", borderBottom: `1px solid ${scrolled ? "rgba(255,255,255,.06)" : "transparent"}`, transition:"background .2s, border-color .2s", pointerEvents: scrolled ? "auto" : "none" }}>
        {scrolled && (
          <div style={{ display:"flex", alignItems:"center", gap:14 }}>
            {game.cover && <div style={{ width:32, height:42, borderRadius:5, overflow:"hidden" }}><img src={game.cover} alt="" style={{ width:"100%", height:"100%", objectFit:"cover" }} /></div>}
            <span style={{ fontFamily:"var(--f-display)", fontWeight:800, fontSize:16, color:"#fff" }}>{game.title}</span>
          </div>
        )}
      </div>

      {/* Cinematic Hero */}
      <div className="cinematic-hero">
        {fullGame.videoId ? (
          <>
            {(heroArt || game.cover) && (
              <div className="cinematic-bg" style={{ backgroundImage:`url(${heroArt ? igdbImg(heroArt, "t_1080p") : game.cover})`, transform:"scale(1)", filter: heroArt ? "brightness(.4)" : "brightness(.15) saturate(1.2)" }} />
            )}
            <div className="yt-bg-wrap">
              <iframe
                key={muted}
                src={`https://www.youtube.com/embed/${fullGame.videoId}?autoplay=1&mute=${muted?1:0}&controls=0&loop=1&playlist=${fullGame.videoId}&playsinline=1&disablekb=1&modestbranding=1&rel=0`}
                allow="autoplay; encrypted-media"
              />
            </div>
            {/* Mute toggle */}
            <button onClick={()=>setMuted(m=>!m)} style={{ position:"absolute", bottom:28, right:28, zIndex:10, width:38, height:38, borderRadius:"50%", background:"rgba(0,0,0,.45)", border:"1px solid rgba(255,255,255,.12)", color:"rgba(255,255,255,.75)", cursor:"pointer", display:"flex", alignItems:"center", justifyContent:"center", fontSize:16, transition:"all .2s" }}
              title={muted?t("enableSound"):t("muteSound")}
              onMouseEnter={e=>{e.currentTarget.style.color="#fff";}}
              onMouseLeave={e=>{e.currentTarget.style.color="rgba(255,255,255,.75)";}}>
              {muted
                ? <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/></svg>
                : <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M19 5a10 10 0 0 1 0 14"/></svg>}
            </button>
          </>
        ) : (
          (heroArt || game.cover) && (
            <div className="cinematic-bg" style={{ backgroundImage:`url(${heroArt ? igdbImg(heroArt, "t_1080p") : game.cover})`, transform: bgLoaded ? "scale(1)" : "scale(1.08)", transition:"transform 1.2s ease, filter .8s ease", filter: bgLoaded ? (heroArt ? "brightness(.55) saturate(1.1)" : "brightness(.35) saturate(1.3)") : "brightness(0) saturate(1)" }} />
          )
        )}
        <div className="cinematic-overlay" />
        <div className="cinematic-overlay-2" />
        <div className="cinematic-tint" />

        <div style={{ position:"relative", zIndex:2, padding:"0 48px 56px", maxWidth:900, width:"100%", animation:"slideUp .45s .05s cubic-bezier(.2,.7,.2,1) both" }}>
          {/* Badges */}
          <div style={{ display:"flex", gap:10, marginBottom:18, flexWrap:"wrap", alignItems:"center" }}>
            <span style={{ fontSize:13, fontFamily:"var(--f-mono)", color:"rgba(255,255,255,.7)" }}>
              {[g.year !== "—" ? g.year : null, g.platform ? g.platform.split("(")[0]?.trim() : null, ...(fullGame.tags||[]).slice(0,3)].filter(Boolean).join("  ·  ")}
            </span>
          </div>

          {/* Title */}
          <h1 style={{ fontFamily:"var(--f-display)", fontWeight:800, fontSize:"clamp(32px,5vw,68px)", lineHeight:.92, letterSpacing:"-1px", color:"#fff", marginBottom:20, textWrap:"balance" }}>
            {game.title}
          </h1>

          {/* Summary */}
          {fullGame.summary && (
            <p style={{ fontSize:16, color:"rgba(255,255,255,.65)", maxWidth:560, lineHeight:1.6, fontFamily:"var(--f-body)", marginBottom:28 }}>
              {(() => { const s = translatedSummary || fullGame.summary; return s.length > 240 ? s.slice(0,240)+"…" : s; })()}
            </p>
          )}

          {/* Stats row */}
          <div style={{ display:"flex", gap:28, marginBottom:32, flexWrap:"wrap", alignItems:"center" }}>
            {userRatings?.[game.id] && (
              <div style={{ display:"flex", alignItems:"center", gap:10 }}>
                <Ring value={userRatings[game.id]?.rating} size={52} />
                <div>
                  <div style={{ fontSize:12, color:"rgba(255,255,255,.3)", fontFamily:"var(--f-body)" }}>{t("myRating")}</div>
                  <div style={{ fontSize:13, color:"rgba(255,255,255,.55)", fontFamily:"var(--f-body)" }}>{t("savedLabel")}</div>
                </div>
              </div>
            )}
            {communityReviews.length > 0 && (
              <div style={{ display:"flex", alignItems:"center", gap:10 }}>
                <div style={{ width:52, height:52, borderRadius:"50%", background:"rgba(255,255,255,.04)", border:"1px solid rgba(255,255,255,.08)", display:"flex", alignItems:"center", justifyContent:"center", fontFamily:"var(--f-display)", fontWeight:800, fontSize:18, color:"#ffd166" }}>{communityReviews.length}</div>
                <div>
                  <div style={{ fontSize:12, color:"rgba(255,255,255,.3)", fontFamily:"var(--f-body)" }}>{t("communityReviews")}</div>
                  <div style={{ fontSize:13, color:"rgba(255,255,255,.55)", fontFamily:"var(--f-body)" }}>{t("ofCommunity")}</div>
                </div>
              </div>
            )}
            {g.pressRating && (
              <div style={{ display:"flex", alignItems:"center", gap:10 }}>
                <div style={{ width:52, height:52, borderRadius:"50%", background:`color-mix(in srgb, ${rc(g.pressRating/10)} 10%, transparent)`, border:`1px solid color-mix(in srgb, ${rc(g.pressRating/10)} 32%, transparent)`, display:"flex", alignItems:"center", justifyContent:"center", fontFamily:"var(--f-display)", fontWeight:800, fontSize:18, color: rc(g.pressRating/10) }}>
                  {g.pressRating}
                </div>
                <div>
                  <div style={{ fontSize:12, color:"rgba(255,255,255,.3)", fontFamily:"var(--f-body)" }}>Score presse</div>
                  <div style={{ fontSize:13, color:"rgba(255,255,255,.55)", fontFamily:"var(--f-body)" }}>{g.pressCount} média{g.pressCount > 1 ? "s" : ""}</div>
                  <a href={`https://www.metacritic.com/search/${encodeURIComponent(game.title)}/`} target="_blank" rel="noopener noreferrer"
                    style={{ fontSize:11, color:"rgba(255,107,53,.7)", fontFamily:"var(--f-ui)", fontWeight:700, textDecoration:"none", display:"inline-flex", alignItems:"center", gap:3, marginTop:3, transition:"color .15s" }}
                    onMouseEnter={e=>e.currentTarget.style.color="#ff6b35"}
                    onMouseLeave={e=>e.currentTarget.style.color="rgba(255,107,53,.7)"}>
                    Voir sur Metacritic →
                  </a>
                </div>
              </div>
            )}
          </div>

          {/* Status buttons */}
          <div style={{ display:"flex", gap:9, flexWrap:"wrap", alignItems:"center" }}>
            {Object.entries(STATUS_CONFIG).map(([key, cfg]) => {
              const on = currentStatus === key;
              return (
                <button key={key} className="status-btn" onClick={() => setStatus(key)}
                  aria-pressed={on} style={{ background: on ? cfg.color : "rgba(255,255,255,.06)", color: on ? "#120a05" : "rgba(255,255,255,.75)", border:`1px solid ${on ? cfg.color : "rgba(255,255,255,.12)"}` }}>
                  <span style={{ fontSize:12, width:12, textAlign:"center" }}>{cfg.icon}</span>
                  <span>{t(`s_${key}`)}</span>
                  {statusLoading && on && <div className="spin" style={{ width:12, height:12, borderWidth:2 }} />}
                </button>
              );
            })}

            {/* Add to list */}
            {user && userLists?.length > 0 && (
              <div style={{ position:"relative" }}>
                <button onClick={()=>setShowListMenu(m=>!m)}
                  className="btn-ghost" style={{ padding:"9px 15px", fontSize:13, gap:6 }}>
                  {addedToList ? `✓ ${addedToList}` : `+ ${t("addToList")}`}
                </button>
                {showListMenu && (
                  <div style={{ position:"absolute", top:"calc(100% + 8px)", left:0, zIndex:50, background:"#161210", border:"1px solid rgba(255,255,255,.1)", borderRadius:12, padding:6, minWidth:180, boxShadow:"0 20px 50px rgba(0,0,0,.7)" }}>
                    {userLists.map(list => (
                      <button key={list.id} onClick={()=>addToList(list.id, list.name)}
                        style={{ display:"block", width:"100%", textAlign:"left", background:"none", border:"none", color:"rgba(255,255,255,.7)", padding:"9px 14px", borderRadius:8, cursor:"pointer", fontSize:13, fontFamily:"var(--f-ui)", fontWeight:600, transition:"all .15s" }}
                        onMouseEnter={e=>{e.currentTarget.style.background="rgba(255,107,53,.1)";e.currentTarget.style.color="#fff";}}
                        onMouseLeave={e=>{e.currentTarget.style.background="none";e.currentTarget.style.color="rgba(255,255,255,.7)";}}>
                        {list.name}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* ── SHARE BUTTON ── */}
            <div style={{ position:"relative" }}>
              <button
                onClick={() => {
                  const url = `${window.location.origin}?game=${game.id}`;
                  if (navigator.share) {
                    navigator.share({ title: game.title, text: `${game.title} — JoystickLog`, url }).catch(()=>{});
                  } else {
                    setShowShareMenu(m => !m);
                  }
                }}
                className="btn-ghost" style={{ padding:"9px 15px", fontSize:13, gap:6 }}>
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><line x1="8.59" y1="13.51" x2="15.42" y2="17.49"/><line x1="15.41" y1="6.51" x2="8.59" y2="10.49"/></svg>
                {t("share")}
              </button>
              {showShareMenu && (
                <div style={{ position:"absolute", top:"calc(100% + 8px)", right:0, zIndex:50, background:"#161210", border:"1px solid rgba(255,255,255,.1)", borderRadius:12, padding:6, minWidth:190, boxShadow:"0 20px 50px rgba(0,0,0,.7)" }}>
                  {[
                    { icon:"𝕏", label: t("shareX"), action: () => { window.open(`https://twitter.com/intent/tweet?text=${encodeURIComponent(`${game.title} — ${window.location.origin}?game=${game.id}`)}`,'_blank'); setShowShareMenu(false); }},
                    { icon:"⧉", label: linkCopied ? t("linkCopied") : t("copyLink"), action: () => { navigator.clipboard.writeText(`${window.location.origin}?game=${game.id}`); setLinkCopied(true); setTimeout(()=>setLinkCopied(false),2000); setShowShareMenu(false); }},
                  ].map(item => (
                    <button key={item.label} onClick={item.action}
                      style={{ display:"flex", alignItems:"center", gap:10, width:"100%", textAlign:"left", background:"none", border:"none", color:"rgba(255,255,255,.7)", padding:"9px 14px", borderRadius:8, cursor:"pointer", fontSize:13, fontFamily:"var(--f-ui)", fontWeight:600, transition:"all .15s" }}
                      onMouseEnter={e=>{e.currentTarget.style.background="rgba(255,107,53,.1)";e.currentTarget.style.color="#fff";}}
                      onMouseLeave={e=>{e.currentTarget.style.background="none";e.currentTarget.style.color="rgba(255,255,255,.7)";}}>
                      <span style={{ fontSize:15 }}>{item.icon}</span>{item.label}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Content below hero */}
      <div style={{ maxWidth:1100, margin:"0 auto", padding:"52px 32px 100px" }}>
        <div className="gp-grid" style={{ display:"grid", gridTemplateColumns:"260px minmax(0,1fr)", gap:32, alignItems:"start" }}>

          {/* ── LEFT SIDEBAR ── */}
          <div>
            {/* Cover */}
            {game.cover && (
              <div style={{ borderRadius:10, overflow:"hidden", border:"1px solid rgba(255,255,255,.09)", boxShadow:"0 24px 60px rgba(0,0,0,.6)", marginBottom:20 }}>
                <div style={{ paddingBottom:"140%", position:"relative" }}>
                  <img src={game.cover} alt={game.title} style={{ position:"absolute", inset:0, width:"100%", height:"100%", objectFit:"cover" }} />
                </div>
              </div>
            )}

            {/* Ma note sidebar */}
            <div style={{ background: myR ? "rgba(255,107,53,.06)" : "rgba(255,255,255,.025)", border:`1px solid ${myR ? "rgba(255,107,53,.22)" : "rgba(255,255,255,.06)"}`, borderRadius:14, padding:"14px 10px", textAlign:"center", transition:"all .3s", marginBottom:18 }}>
              <div style={{ fontSize:13, color: myR ? "rgba(255,107,53,.7)" : "rgba(255,255,255,.22)", fontFamily:"var(--f-ui)", fontWeight:500, letterSpacing:0, marginBottom:10 }}>{t("myRating")}</div>
              <Ring value={myR || null} size={52} />
              <div style={{ fontSize:10, color:"rgba(255,255,255,.22)", fontFamily:"var(--f-body)", marginTop:8 }}>
                {myR ? RATING_LABELS[myR] : "—"}
              </div>
            </div>

            {/* Status buttons — vertical */}
            <div style={{ display:"flex", flexDirection:"column", gap:7 }}>
              {Object.entries(STATUS_CONFIG).map(([key, cfg]) => {
                const on = currentStatus === key;
                return (
                  <button key={key} className="status-btn" onClick={() => setStatus(key)}
                    aria-pressed={on} style={{ width:"100%", justifyContent:"flex-start", background: on ? `${cfg.color}1f` : "transparent", color: on ? cfg.color : "rgba(255,255,255,.55)", border:`1px solid ${on ? cfg.color+"66" : "rgba(255,255,255,.08)"}`, padding:"10px 14px", borderRadius:8, fontSize:13 }}>
                    <span style={{ fontSize:12, width:14, textAlign:"center", marginRight:6 }}>{cfg.icon}</span>
                    <span style={{ fontFamily:"var(--f-ui)", fontWeight:600 }}>{t(`s_${key}`)}</span>
                    {statusLoading && on && <div className="spin" style={{ width:12, height:12, borderWidth:2, marginLeft:"auto" }} />}
                    {on && !statusLoading && <span style={{ marginLeft:"auto", fontSize:10, opacity:.6 }}>✓</span>}
                  </button>
                );
              })}
            </div>

            {/* ── Affiliate buy button ── */}
            <div style={{ marginTop:14 }}>
              <div style={{ fontSize:13, color:"var(--c-text-3)", fontFamily:"var(--f-ui)", fontWeight:500, letterSpacing:0, marginBottom:8 }}>Acheter</div>
              <a
                href={`https://www.instant-gaming.com/fr/rechercher/?query=${encodeURIComponent(game.title)}&igr=gamer-f4e324`}
                target="_blank" rel="noopener noreferrer sponsored"
                className="row" style={{ display:"flex", alignItems:"center", gap:10, padding:"10px 12px", textDecoration:"none", marginBottom:6 }}>
                <svg width="20" height="20" viewBox="0 0 40 40" fill="none" style={{ flexShrink:0 }}>
                  <rect width="40" height="40" rx="8" fill="#00c853"/>
                  <text x="50%" y="56%" dominantBaseline="middle" textAnchor="middle" fontSize="17" fontWeight="700" fill="white">IG</text>
                </svg>
                <div>
                  <div style={{ fontSize:12, fontWeight:700, color:"rgba(255,255,255,.85)", fontFamily:"var(--f-ui)", lineHeight:1.2 }}>Instant Gaming</div>
                  <div style={{ fontSize:11, color:"var(--c-text-3)", fontFamily:"var(--f-ui)", marginTop:1 }}>Voir les prix</div>
                </div>
              </a>
              <a
                href={`https://www.amazon.fr/s?k=${encodeURIComponent(game.title)}&i=videogames&tag=joysticklog-21&ref=sr_nr_n_1`}
                target="_blank" rel="noopener noreferrer sponsored"
                className="row" style={{ display:"flex", alignItems:"center", gap:10, padding:"10px 12px", textDecoration:"none" }}>
                <svg width="20" height="20" viewBox="0 0 40 40" fill="none" style={{ flexShrink:0 }}>
                  <rect width="40" height="40" rx="8" fill="#ff9900"/>
                  <text x="50%" y="55%" dominantBaseline="middle" textAnchor="middle" fontSize="18" fill="white">a</text>
                </svg>
                <div>
                  <div style={{ fontSize:12, fontWeight:700, color:"rgba(255,255,255,.85)", fontFamily:"var(--f-ui)", lineHeight:1.2 }}>Amazon.fr</div>
                  <div style={{ fontSize:11, color:"var(--c-text-3)", fontFamily:"var(--f-ui)", marginTop:1 }}>Voir les prix</div>
                </div>
              </a>
              <div style={{ fontSize:11, color:"var(--c-text-4)", fontFamily:"var(--f-body)", marginTop:8, lineHeight:1.5 }}>
                Liens affiliés — commission sans surcoût pour toi.
              </div>
            </div>
          </div>

          {/* ── RIGHT MAIN ── */}
          <div style={{ display:"flex", flexDirection:"column", gap:16 }}>

            {/* ── RATING CARD ── */}
            <div ref={reviewRef} className={scrollToReview ? "rate-focus" : undefined} style={{ background:"var(--c-el)", border:"1px solid var(--c-border-s)", borderRadius:12, overflow:"hidden", scrollMarginTop:80 }}>
              <div style={{ padding:"24px 26px 26px" }}>
                <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center", marginBottom:20 }}>
                  <div style={{ fontSize:13, color:"var(--c-text-3)", fontFamily:"var(--f-ui)", fontWeight:500, letterSpacing:0 }}>
                    {saved ? t("reviewPublished") : user ? t("myReview") : t("rateGame")}
                  </div>
                  {saved && (
                    <button onClick={() => setSaved(false)} style={{ background:"rgba(255,255,255,.05)", border:"1px solid rgba(255,255,255,.09)", borderRadius:8, color:"rgba(255,255,255,.35)", cursor:"pointer", fontSize:11, padding:"5px 12px", fontFamily:"var(--f-ui)", fontWeight:600, transition:"all .15s" }}
                      onMouseEnter={e=>{e.currentTarget.style.borderColor="rgba(255,107,53,.35)";e.currentTarget.style.color="#ff6b35";}}
                      onMouseLeave={e=>{e.currentTarget.style.borderColor="rgba(255,255,255,.09)";e.currentTarget.style.color="rgba(255,255,255,.35)";}}>
                      {t("editBtn")}
                    </button>
                  )}
                </div>

                {!saved ? (
                  <>
                    {/* Big number preview */}
                    <div style={{ display:"flex", alignItems:"flex-end", gap:14, marginBottom:22 }}>
                      <div style={{ fontFamily:"var(--f-display)", fontSize:80, fontWeight:800, lineHeight:1, color: (hovR||myR) ? rc(hovR||myR) : "rgba(255,255,255,.07)", transition:"color .12s", fontFamily:"var(--f-mono)", letterSpacing:"-3px" }}>
                        {hovR || myR || "?"}
                      </div>
                      <div style={{ paddingBottom:12 }}>
                        <div style={{ fontSize:18, color:"rgba(255,255,255,.12)", fontFamily:"var(--f-display)", fontWeight:700, lineHeight:1, marginBottom:5 }}>/10</div>
                        <div style={{ fontSize:14, color:(hovR||myR) ? rc(hovR||myR) : "rgba(255,255,255,.18)", fontFamily:"var(--f-ui)", fontWeight:600, transition:"color .12s", minWidth:120 }}>
                          {(hovR||myR) ? t(`r${hovR||myR}`) : t("choose")}
                        </div>
                      </div>
                    </div>

                    {/* Equalizer bars */}
                    <div style={{ display:"flex", gap:5, alignItems:"flex-end", height:76, marginBottom:22, padding:"0 2px" }}>
                      {Array.from({length:10},(_,i) => {
                        const v=i+1, on=v<=(hovR||myR), col=rc(v);
                        const barH = Math.round(12 + (v/10)*88);
                        return (
                          <div key={v}
                            onClick={() => user ? setMyR(v) : onAuthRequired()}
                            onMouseEnter={() => setHovR(v)}
                            onMouseLeave={() => setHovR(0)}
                            title={`${v} — ${RATING_LABELS[v]}`}
                            style={{ flex:1, height:`${barH}%`, borderRadius:"4px 4px 0 0", background: on ? col : "rgba(255,255,255,.07)", cursor:"pointer", transition:"background .12s, transform .12s", transform:hovR===v?"scaleY(1.04)":"none", transformOrigin:"bottom" }}
                          />
                        );
                      })}
                    </div>

                    {/* Number labels under bars */}
                    <div style={{ display:"flex", gap:5, marginBottom:20, padding:"0 2px" }}>
                      {Array.from({length:10},(_,i) => {
                        const v=i+1, on=v<=(hovR||myR);
                        return <div key={v} style={{ flex:1, textAlign:"center", fontSize:10, fontWeight:700, fontFamily:"var(--f-ui)", color: on ? rc(v) : "rgba(255,255,255,.14)", transition:"color .12s" }}>{v}</div>;
                      })}
                    </div>

                    {/* Textarea */}
                    <textarea value={txt} onChange={e => setTxt(e.target.value.slice(0,500))}
                      placeholder={user ? t("reviewPlaceholder") : t("loginToReview")}
                      disabled={!user}
                      rows={4}
                      style={{ width:"100%", background:"rgba(255,255,255,.03)", border:"1px solid rgba(255,255,255,.07)", borderRadius:12, color:"rgba(255,255,255,.8)", padding:"14px 16px", fontSize:14, resize:"none", outline:"none", transition:"border-color .18s, background .18s", lineHeight:1.65, fontFamily:"var(--f-body)", opacity:user?1:.45 }}
                      onFocus={e=>{e.target.style.borderColor="rgba(255,107,53,.4)";e.target.style.background="rgba(255,255,255,.045)";}}
                      onBlur={e=>{e.target.style.borderColor="rgba(255,255,255,.07)";e.target.style.background="rgba(255,255,255,.03)";}}
                    />
                    <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center", marginTop:12 }}>
                      <span style={{ fontSize:11, color:"rgba(255,255,255,.16)", fontFamily:"var(--f-ui)" }}>{txt.length}/500</span>
                      <button className="btn" onClick={publish} disabled={loading||(!myR&&!!user)} style={{ display:"flex", alignItems:"center", gap:8, padding:"11px 28px" }}>
                        {loading && <div className="spin" style={{ width:14, height:14, borderWidth:2 }} />}
                        {loading ? t("publishing") : user ? `${t("publishBtn")}${myR ? ` · ${myR}/10` : ""}` : t("loginBtn2")}
                      </button>
                    </div>
                  </>
                ) : (
                  /* ── Review card ── */
                  <div style={{ animation:"fadeIn .3s" }}>
                    <div style={{ display:"flex", alignItems:"center", gap:20, marginBottom:20, padding:"18px 20px", background:"rgba(255,255,255,.03)", border:"1px solid var(--c-border-s)", borderRadius:10 }}>
                      <div style={{ fontFamily:"var(--f-display)", fontSize:64, fontWeight:800, lineHeight:1, color:rc(myR), flexShrink:0, fontFamily:"var(--f-mono)", letterSpacing:"-2px" }}>{myR}</div>
                      <div>
                        <div style={{ fontFamily:"var(--f-display)", fontSize:22, fontWeight:800, color:"#fff", marginBottom:4 }}>{RATING_LABELS[myR]}</div>
                        <div style={{ display:"flex", gap:4 }}>
                          {Array.from({length:10},(_,i) => (
                            <div key={i} style={{ width:20, height:4, borderRadius:2, background: i<myR ? rc(myR) : "rgba(255,255,255,.08)", transition:"background .2s" }} />
                          ))}
                        </div>
                      </div>
                    </div>
                    {txt && (
                      <blockquote style={{ margin:0, padding:"16px 20px 16px 20px", borderLeft:`3px solid ${rc(myR)}55`, background:"rgba(255,255,255,.02)", borderRadius:"0 12px 12px 0" }}>
                        <p style={{ color:"rgba(255,255,255,.75)", fontSize:15, lineHeight:1.65, fontFamily:"var(--f-body)", margin:0, whiteSpace:"pre-wrap" }}>{txt}</p>
                      </blockquote>
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* ── SYNOPSIS ── */}
            {fullGame.summary && (
              <div style={{ background:"var(--c-el)", border:"1px solid var(--c-border-s)", borderRadius:12, padding:"22px 26px" }}>
                <div style={{ display:"flex", alignItems:"center", gap:8, marginBottom:14 }}>
                  <div style={{ fontSize:13, color:"var(--c-text-3)", fontFamily:"var(--f-ui)", fontWeight:500, letterSpacing:0 }}>{t("synopsis")}</div>
                  {translating && <div className="spin" style={{ width:12, height:12, borderWidth:1.5 }} />}
                </div>
                <p style={{ color:"rgba(255,255,255,.72)", fontSize:15, lineHeight:1.7, fontFamily:"var(--f-body)", margin:0 }}>
                  {(() => { const s = translatedSummary || fullGame.summary || ""; return expanded || s.length <= 300 ? s : s.slice(0,300)+"…"; })()}
                </p>
                {(translatedSummary || fullGame.summary || "").length > 300 && (
                  <button onClick={() => setExpanded(!expanded)} style={{ background:"none", border:"none", color:"rgba(255,107,53,.7)", cursor:"pointer", fontSize:13, padding:"10px 0 0", fontFamily:"var(--f-ui)", fontWeight:600 }}>
                    {expanded ? t("readLess") : t("readMore")}
                  </button>
                )}
              </div>
            )}

            {/* ── CAPTURES ── */}
            {g.shots?.length > 0 && (
              <div>
                <div className="gp-label">Captures <span>{g.shots.length}</span></div>
                <div className="gp-shots">
                  {g.shots.map((id, i) => (
                    <button key={id} className="gp-shot" onClick={() => setShotIdx(i)} aria-label={`Agrandir la capture ${i + 1}`}>
                      <img src={igdbImg(id, "t_screenshot_med")} alt="" loading="lazy" decoding="async" />
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* ── INFO GRID ── */}
            <div style={{ display:"grid", gridTemplateColumns:"repeat(2,minmax(0,1fr))", gap:10 }}>
              {[
                { label:t("platform"), value: (() => { const p = (fullGame.allPlatforms?.length > 0 ? fullGame.allPlatforms : [fullGame.platform]).filter(Boolean); const shown = p.slice(0,5).map(x=>x?.split("(")[0]?.trim()).filter(Boolean).join(", "); return p.length > 5 ? shown + ` +${p.length-5}` : shown; })() },
                { label:t("releaseYear"), value:fullGame.year },
                { label:t("mainGenre"), value:fullGame.genre },
                { label:t("communityCount"), value:communityReviews.length > 0 ? `${communityReviews.length} ${t("avisCount")}` : t("beFirst") },
              ].map(({ label, value }) => (
                <div key={label} className="stat-card" style={{ padding:"14px 16px" }}>
                  <div>
                    <div style={{ fontSize:12, color:"var(--c-text-3)", fontFamily:"var(--f-ui)", marginBottom:4 }}>{label}</div>
                    <div style={{ fontSize:14, color:"rgba(255,255,255,.88)", fontFamily:"var(--f-ui)", fontWeight:600 }}>{value || "—"}</div>
                  </div>
                </div>
              ))}
            </div>

            {/* Tags */}
            {(fullGame.tags?.length > 0) && (
              <div style={{ display:"flex", gap:8, flexWrap:"wrap" }}>
                {(fullGame.tags||[]).map(t => (
                  <span key={t} style={{ background:"rgba(255,255,255,.04)", border:"1px solid rgba(255,255,255,.08)", color:"rgba(255,255,255,.38)", borderRadius:6, padding:"5px 12px", fontSize:12, fontFamily:"var(--f-ui)", fontWeight:600 }}>{t}</span>
                ))}
              </div>
            )}

            {/* ── SÉRIE ── */}
            {series.length > 0 && (
              <div style={{ background:"var(--c-el)", border:"1px solid var(--c-border-s)", borderRadius:12, overflow:"hidden" }}>
                <div style={{ padding:"22px 26px 26px" }}>
                  <div style={{ display:"flex", alignItems:"center", justifyContent:"space-between", marginBottom:18 }}>
                    <div className="sect-h">
                      <span style={{ fontSize:13, color:"var(--c-text-3)", fontFamily:"var(--f-ui)", fontWeight:500, letterSpacing:0 }}>Série</span>
                    </div>
                    <span style={{ fontSize:11, color:"rgba(255,255,255,.2)", fontFamily:"var(--f-ui)" }}>{series.length} jeu{series.length>1?"x":""}</span>
                  </div>
                  <div style={{ display:"grid", gridTemplateColumns:"repeat(auto-fill,minmax(90px,1fr))", gap:10 }}>
                    {series.map(g => {
                      const cover = g.cover?.url ? `https:${g.cover.url.replace("t_thumb","t_cover_big")}` : null;
                      const year = g.first_release_date ? new Date(g.first_release_date*1000).getFullYear() : null;
                      return (
                        <div key={g.id} onClick={()=>{ if(onNavigate) onNavigate(g); }} style={{ cursor:"pointer", transition:"transform .2s" }}
                          onMouseEnter={e=>e.currentTarget.style.transform="translateY(-4px)"}
                          onMouseLeave={e=>e.currentTarget.style.transform="translateY(0)"}>
                          <div style={{ borderRadius:10, overflow:"hidden", border:"1px solid rgba(255,255,255,.08)", marginBottom:6, paddingBottom:"140%", position:"relative", background:"#0d0b09" }}>
                            {cover
                              ? <img src={cover} alt={g.name} loading="lazy" style={{ position:"absolute", inset:0, width:"100%", height:"100%", objectFit:"cover" }} />
                              : <div style={{ position:"absolute", inset:0, display:"flex", alignItems:"center", justifyContent:"center", fontSize:22 }} />
                            }
                          </div>
                          <div style={{ fontSize:11, fontFamily:"var(--f-ui)", fontWeight:700, color:"rgba(255,255,255,.7)", lineHeight:1.2, marginBottom:2, overflow:"hidden", textOverflow:"ellipsis", whiteSpace:"nowrap" }}>{g.name}</div>
                          {year && <div style={{ fontSize:10, color:"rgba(255,255,255,.25)", fontFamily:"var(--f-body)" }}>{year}</div>}
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}

            {/* ── DÉRIVÉS (DLC / Extensions) ── */}
            {dlcs.length > 0 && (
              <div style={{ background:"var(--c-el)", border:"1px solid var(--c-border-s)", borderRadius:12, overflow:"hidden" }}>
                <div style={{ padding:"22px 26px 26px" }}>
                  <div style={{ display:"flex", alignItems:"center", justifyContent:"space-between", marginBottom:18 }}>
                    <div className="sect-h">
                      <span style={{ fontSize:13, color:"var(--c-text-3)", fontFamily:"var(--f-ui)", fontWeight:500, letterSpacing:0 }}>{t("dlcSection")}</span>
                    </div>
                    <span style={{ fontSize:11, color:"rgba(255,255,255,.2)", fontFamily:"var(--f-ui)" }}>{dlcs.length} {dlcs.length>1?t("contents"):t("content")}</span>
                  </div>
                  <div style={{ display:"flex", gap:10, overflowX:"auto", paddingBottom:6 }}>
                    {dlcs.map(dlc => {
                      const cover = dlc.cover?.url ? `https:${dlc.cover.url.replace("t_thumb","t_cover_big")}` : null;
                      const year = dlc.first_release_date ? new Date(dlc.first_release_date*1000).getFullYear() : null;
                      const typeLabel = DLC_LABELS[dlc.game_type ?? dlc.category] || t("dlcDLC");
                      return (
                        <div key={dlc.id} style={{ flexShrink:0, width:100 }}>
                          <div style={{ width:100, height:134, borderRadius:12, overflow:"hidden", background:"rgba(255,255,255,.06)", border:"1px solid rgba(167,139,250,.15)", position:"relative" }}>
                            {cover
                              ? <img src={cover} alt={dlc.name} loading="lazy" style={{ width:"100%", height:"100%", objectFit:"cover" }} />
                              : <div style={{ width:"100%", height:"100%", display:"flex", alignItems:"center", justifyContent:"center", fontSize:28 }} />
                            }
                            <div style={{ position:"absolute", bottom:5, left:5, right:5 }}>
                              <span style={{ background:"rgba(12,11,16,.85)", borderRadius:4, padding:"1px 6px", fontSize:9, color:"#fff", fontFamily:"var(--f-ui)", fontWeight:700 }}>{typeLabel}</span>
                            </div>
                          </div>
                          <div style={{ marginTop:7, fontSize:11, fontWeight:700, color:"rgba(255,255,255,.7)", fontFamily:"var(--f-ui)", lineHeight:1.2, textAlign:"center", overflow:"hidden", textOverflow:"ellipsis", whiteSpace:"nowrap" }}>{dlc.name}</div>
                          {year && <div style={{ fontSize:10, color:"rgba(255,255,255,.25)", fontFamily:"var(--f-body)", textAlign:"center" }}>{year}</div>}
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}

            {/* ── ÉDITIONS ── */}
            {editions.length > 0 && (
              <div style={{ background:"var(--c-el)", border:"1px solid var(--c-border-s)", borderRadius:12, overflow:"hidden" }}>
                <div style={{ padding:"22px 26px 26px" }}>
                  <div style={{ display:"flex", alignItems:"center", justifyContent:"space-between", marginBottom:18 }}>
                    <div className="sect-h">
                      <span style={{ fontSize:13, color:"var(--c-text-3)", fontFamily:"var(--f-ui)", fontWeight:500, letterSpacing:0 }}>Éditions</span>
                    </div>
                    <span style={{ fontSize:11, color:"rgba(255,255,255,.2)", fontFamily:"var(--f-ui)" }}>{editions.length} édition{editions.length>1?"s":""}</span>
                  </div>
                  <div style={{ display:"flex", flexDirection:"column", gap:10 }}>
                    {editions.map(ed => {
                      const cover = ed.cover?.url ? `https:${ed.cover.url.replace("t_thumb","t_cover_big")}` : null;
                      const year = ed.first_release_date ? new Date(ed.first_release_date*1000).getFullYear() : null;
                      return (
                        <div key={ed.id} style={{ display:"flex", alignItems:"center", gap:14, background:"rgba(255,255,255,.02)", border:"1px solid rgba(255,255,255,.05)", borderRadius:14, padding:"12px 14px", transition:"all .2s", cursor:"default" }}
                          onMouseEnter={e=>{ e.currentTarget.style.borderColor="rgba(255,209,102,.22)"; e.currentTarget.style.background="rgba(255,209,102,.04)"; }}
                          onMouseLeave={e=>{ e.currentTarget.style.borderColor="rgba(255,255,255,.05)"; e.currentTarget.style.background="rgba(255,255,255,.02)"; }}>
                          {cover
                            ? <img src={cover} alt={ed.name} loading="lazy" style={{ width:42, height:56, borderRadius:8, objectFit:"cover", flexShrink:0, border:"1px solid rgba(255,255,255,.08)" }} />
                            : <div style={{ width:42, height:56, borderRadius:8, background:"rgba(255,255,255,.04)", border:"1px solid rgba(255,255,255,.08)", display:"flex", alignItems:"center", justifyContent:"center", fontSize:18, flexShrink:0 }}>🎮</div>
                          }
                          <div style={{ flex:1, minWidth:0 }}>
                            <div style={{ fontFamily:"var(--f-ui)", fontWeight:700, fontSize:13, color:"rgba(255,255,255,.82)", marginBottom:4, overflow:"hidden", textOverflow:"ellipsis", whiteSpace:"nowrap" }}>{ed.name}</div>
                            {year && <span style={{ fontSize:11, color:"rgba(255,255,255,.22)", fontFamily:"var(--f-body)" }}>{year}</span>}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}

            {/* ── AVIS COMMUNAUTÉ ── */}
            <div style={{ background:"var(--c-el)", border:"1px solid var(--c-border-s)", borderRadius:12, overflow:"hidden" }}>
              <div style={{ padding:"22px 26px 26px" }}>
                <div style={{ display:"flex", alignItems:"center", justifyContent:"space-between", marginBottom:20 }}>
                  <div className="sect-h">
                    <span style={{ fontSize:13, color:"var(--c-text-3)", fontFamily:"var(--f-ui)", fontWeight:500, letterSpacing:0 }}>{t("communitySection")}</span>
                  </div>
                  {communityReviews.length > 0 && (
                    <span style={{ fontSize:11, color:"rgba(255,255,255,.2)", fontFamily:"var(--f-ui)" }}>{communityReviews.length} {t("avisCount")}</span>
                  )}
                </div>

                {communityReviews.length === 0 ? (
                  <div style={{ textAlign:"center", padding:"28px 0", color:"rgba(255,255,255,.15)", fontFamily:"var(--f-body)" }}>
                    
                    <div style={{ fontSize:13 }}>{t("noReviews").split("\n").map((l,i)=><span key={i}>{l}{i===0&&<br/>}</span>)}</div>
                  </div>
                ) : (
                  <div style={{ display:"flex", flexDirection:"column", gap:16 }}>
                    {communityReviews.map(rv => {
                      const col = rc(rv.rating);
                      const initials = rv.user_display ? rv.user_display.slice(0,2).toUpperCase() : "??";
                      const rxCounts = reactions[rv.user_id] || {};
                      const myRx = myReactions[rv.user_id] || [];
                      const rvReplies = replies[rv.user_id] || [];
                      const isReplying = replyingTo === rv.user_id;
                      return (
                        <ReviewCard key={rv.user_id}
                          rv={rv} pioneer={!!firstRaterId && rv.user_id === firstRaterId} col={col} initials={initials} rxCounts={rxCounts} myRx={myRx}
                          rvReplies={rvReplies} isReplying={isReplying} replyText={replyText}
                          liked={myLikes.has(rv.user_id)} likeCount={likes[rv.user_id]||0}
                          onUserClick={onUserClick} onLike={toggleLike} onReact={toggleReaction}
                          onReplyToggle={()=>{ setReplyingTo(isReplying?null:rv.user_id); setReplyText(""); }}
                          onReplyChange={setReplyText} onReplySubmit={()=>submitReply(rv.user_id)}
                          onReplyCancel={()=>{ setReplyingTo(null); setReplyText(""); }}
                          onEditSave={editComment}
                          user={user} onAuthRequired={onAuthRequired}
                          t={t} />
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

          </div>
        </div>
      </div>

    </div>
  );
};

/* ── AVATAR GALLERY ───────────────────────────────────────── */
// lorelei-neutral = serious/neutral expression by default
// ── CUSTOM SVG AVATARS ────────────────────────────────────────
// Each avatar is a self-contained SVG string: bg gradient + face + unique hat
const mkSvg = (bg1, bg2, face, hat) => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">
<defs>
  <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="${bg1}"/><stop offset="100%" stop-color="${bg2}"/></linearGradient>
  <clipPath id="c"><rect width="100" height="100" rx="18"/></clipPath>
</defs>
<rect width="100" height="100" rx="18" fill="url(#bg)"/>
<!-- neck -->
<rect x="41" y="68" width="18" height="14" rx="4" fill="#c8956b"/>
<!-- shoulders -->
<ellipse cx="50" cy="88" rx="28" ry="14" fill="#1a1a2e"/>
<!-- head -->
<ellipse cx="50" cy="54" rx="20" ry="22" fill="#c8956b"/>
<!-- ears -->
<ellipse cx="30" cy="55" rx="4" ry="5" fill="#c8956b"/>
<ellipse cx="70" cy="55" rx="4" ry="5" fill="#c8956b"/>
<!-- eyes -->
${face}
<!-- hat -->
${hat}
</svg>`)}`;

// face variants
const FACE_STERN  = `<ellipse cx="43" cy="52" rx="3.5" ry="2.5" fill="#1a0a00"/><ellipse cx="57" cy="52" rx="3.5" ry="2.5" fill="#1a0a00"/><path d="M44 48 Q43 46 42 48" stroke="#6b4226" stroke-width="1.5" fill="none"/><path d="M56 48 Q57 46 58 48" stroke="#6b4226" stroke-width="1.5" fill="none"/><path d="M44 62 Q50 60 56 62" stroke="#6b4226" stroke-width="1.5" fill="none"/>`;
const FACE_FIERCE = `<ellipse cx="43" cy="52" rx="3.5" ry="2" fill="#1a0a00"/><ellipse cx="57" cy="52" rx="3.5" ry="2" fill="#1a0a00"/><path d="M41 47 Q43 45 45 47" stroke="#5a3010" stroke-width="2" fill="none"/><path d="M55 47 Q57 45 59 47" stroke="#5a3010" stroke-width="2" fill="none"/><path d="M45 63 Q50 61 55 63" stroke="#6b4226" stroke-width="1.5" fill="none"/>`;
const FACE_CALM   = `<ellipse cx="43" cy="53" rx="3" ry="3.5" fill="#1a0a00"/><ellipse cx="57" cy="53" rx="3" ry="3.5" fill="#1a0a00"/><circle cx="44" cy="52" r="1" fill="white" opacity=".6"/><circle cx="58" cy="52" r="1" fill="white" opacity=".6"/><path d="M45 63 Q50 65 55 63" stroke="#6b4226" stroke-width="1.5" fill="none"/>`;
const FACE_DARK   = `<ellipse cx="43" cy="52" rx="3.5" ry="3" fill="#ff3030" opacity=".9"/><ellipse cx="57" cy="52" rx="3.5" ry="3" fill="#ff3030" opacity=".9"/><path d="M44 63 Q50 61 56 63" stroke="#8b0000" stroke-width="1.5" fill="none"/>`;
const FACE_GLOWING= `<ellipse cx="43" cy="52" rx="3.5" ry="3" fill="#00cfff"/><ellipse cx="57" cy="52" rx="3.5" ry="3" fill="#00cfff"/><circle cx="43" cy="52" r="2" fill="white" opacity=".5"/><circle cx="57" cy="52" r="2" fill="white" opacity=".5"/><path d="M45 63 Q50 65 55 63" stroke="#00cfff" stroke-width="1.5" fill="none"/>`;
const FACE_WISE   = `<ellipse cx="43" cy="53" rx="3" ry="3" fill="#2a1a00"/><ellipse cx="57" cy="53" rx="3" ry="3" fill="#2a1a00"/><path d="M40 47 Q43 45 46 47" stroke="#4a3010" stroke-width="1.8" fill="none"/><path d="M54 47 Q57 45 60 47" stroke="#4a3010" stroke-width="1.8" fill="none"/><path d="M42 38 Q43 36 45 38" stroke="#888" stroke-width="1.2" fill="none"/><path d="M55 38 Q57 36 59 38" stroke="#888" stroke-width="1.2" fill="none"/><path d="M45 63 Q50 65 55 63" stroke="#6b4226" stroke-width="1.5" fill="none"/>`;

// hat definitions
const HAT_KNIGHT    = `<path d="M30 44 Q30 25 50 23 Q70 25 70 44 Z" fill="#888"/><rect x="25" y="42" width="50" height="6" rx="2" fill="#666"/><rect x="32" y="30" width="36" height="20" rx="2" fill="#777"/><rect x="43" y="36" width="14" height="10" rx="1" fill="#1a1a2e"/>`;
const HAT_VIKING    = `<path d="M28 46 Q30 25 50 22 Q70 25 72 46 Z" fill="#8B4513"/><rect x="24" y="44" width="52" height="7" rx="2" fill="#6B3410"/><ellipse cx="24" cy="46" rx="6" ry="4" fill="#e8d5a0"/><ellipse cx="76" cy="46" rx="6" ry="4" fill="#e8d5a0"/><path d="M38 22 Q35 14 32 10" stroke="#8B4513" stroke-width="3" fill="none"/><path d="M62 22 Q65 14 68 10" stroke="#8B4513" stroke-width="3" fill="none"/>`;
const HAT_MAGE      = `<polygon points="50,5 30,45 70,45" fill="#4a0080"/><polygon points="50,5 30,45 70,45" fill="none" stroke="#9b30ff" stroke-width="1"/><rect x="24" y="43" width="52" height="7" rx="3" fill="#6a00b0"/><circle cx="50" cy="8" r="4" fill="#ffd700"/><path d="M42 20 L46 24 M54 18 L50 23" stroke="#ffd700" stroke-width="1" fill="none"/>`;
const HAT_NINJA     = `<rect x="28" y="32" width="44" height="28" rx="4" fill="#1a1a1a"/><rect x="28" y="50" width="44" height="12" rx="4" fill="#111"/><rect x="28" y="46" width="44" height="8" fill="#222"/><rect x="25" y="52" width="10" height="4" rx="1" fill="#1a1a1a"/><rect x="65" y="52" width="10" height="4" rx="1" fill="#1a1a1a"/>`;
const HAT_PIRATE    = `<path d="M22 46 Q25 28 50 24 Q75 28 78 46 Z" fill="#1a1a1a"/><rect x="18" y="44" width="64" height="8" rx="3" fill="#111"/><path d="M38 32 L50 26 L62 32" stroke="white" stroke-width="2" fill="none"/><circle cx="50" cy="26" r="3" fill="white"/><rect x="44" y="20" width="12" height="8" rx="1" fill="white"/><rect x="48" y="16" width="4" height="8" rx="1" fill="white"/>`;
const HAT_SAMURAI   = `<path d="M25 44 Q28 30 50 26 Q72 30 75 44" fill="#8B0000" stroke="#600" stroke-width="1"/><path d="M20 44 Q22 36 50 32 Q78 36 80 44" fill="none" stroke="#8B0000" stroke-width="3"/><rect x="24" y="42" width="52" height="6" rx="1" fill="#600"/><path d="M42 26 Q50 20 58 26" fill="#ffd700" stroke="#cc9900" stroke-width="1"/>`;
const HAT_WIZARD    = `<polygon points="50,3 28,46 72,46" fill="#1a3a6b"/><polygon points="50,3 28,46 72,46" fill="none" stroke="#4488ff" stroke-width="1.5"/><rect x="22" y="44" width="56" height="8" rx="4" fill="#2a4a8b"/><circle cx="42" cy="25" r="2" fill="#fff" opacity=".7"/><circle cx="58" cy="32" r="1.5" fill="#fff" opacity=".7"/><circle cx="50" cy="18" r="1.5" fill="#ffd700"/><circle cx="35" cy="38" r="1" fill="#fff" opacity=".5"/>`;
const HAT_ARCHER    = `<path d="M30 42 Q32 28 50 25 Q68 28 70 42" fill="#2d5a1b" stroke="#1a3a0a" stroke-width="1"/><path d="M35 34 Q50 28 65 34" fill="none" stroke="#1a3a0a" stroke-width="1.5"/><rect x="28" y="40" width="44" height="7" rx="2" fill="#1a3a0a"/><rect x="47" y="18" width="6" height="10" rx="1" fill="#8B4513"/><path d="M44 18 L50 12 L56 18" fill="#8B4513"/>`;
const HAT_PALADIN   = `<path d="M30 44 Q30 24 50 20 Q70 24 70 44 Z" fill="#c0a020"/><rect x="25" y="42" width="50" height="7" rx="2" fill="#a08010"/><path d="M42 34 L50 28 L58 34 L58 44 L42 44 Z" fill="#e0c040"/><path d="M50 28 L50 44 M42 36 L58 36" stroke="#c0a020" stroke-width="1.5"/>`;
const HAT_BERSERKER = `<path d="M28 46 Q28 28 50 24 Q72 28 72 46 Z" fill="#5a2a00"/><rect x="24" y="44" width="52" height="7" rx="2" fill="#3a1a00"/><path d="M28 36 Q24 28 20 30" stroke="#5a2a00" stroke-width="4" fill="none" stroke-linecap="round"/><path d="M72 36 Q76 28 80 30" stroke="#5a2a00" stroke-width="4" fill="none" stroke-linecap="round"/><path d="M36 26 Q34 18 38 16" stroke="#8B0000" stroke-width="2.5" fill="none"/><path d="M64 26 Q66 18 62 16" stroke="#8B0000" stroke-width="2.5" fill="none"/>`;
const HAT_DRUID     = `<path d="M30 45 Q32 32 50 28 Q68 32 70 45" fill="#2d5a1b"/><rect x="26" y="43" width="48" height="7" rx="3" fill="#1a3a0a"/><path d="M40 32 Q42 24 50 22 Q58 24 60 32" fill="#3a7a20"/><circle cx="50" cy="22" r="4" fill="#5aaa30"/><path d="M44 24 Q42 18 38 20 M56 24 Q58 18 62 20" stroke="#2d5a1b" stroke-width="1.5" fill="none"/>`;
const HAT_SPY       = `<path d="M22 46 Q25 30 50 26 Q75 30 78 46 Z" fill="#1a1a1a"/><rect x="18" y="44" width="64" height="7" rx="2" fill="#111"/><rect x="30" y="50" width="40" height="4" fill="#111"/><ellipse cx="50" cy="26" rx="15" ry="4" fill="#222"/>`;
const HAT_CYBORG    = `<path d="M28 46 Q28 26 50 22 Q72 26 72 46 Z" fill="#2a2a3a"/><rect x="24" y="44" width="52" height="7" rx="2" fill="#1a1a2a"/><rect x="38" y="26" width="24" height="16" rx="3" fill="#00cfff" opacity=".3"/><rect x="38" y="26" width="24" height="16" rx="3" fill="none" stroke="#00cfff" stroke-width="1.5"/><circle cx="44" cy="34" r="3" fill="#00cfff"/><circle cx="56" cy="34" r="3" fill="#ff3030"/><path d="M28 38 L34 38 M66 38 L72 38" stroke="#00cfff" stroke-width="2"/>`;
const HAT_DEMON     = `<path d="M30 46 Q30 28 50 24 Q70 28 70 46 Z" fill="#4a0000"/><rect x="26" y="44" width="48" height="7" rx="2" fill="#300000"/><path d="M34 30 Q30 18 28 12" stroke="#8B0000" stroke-width="4" stroke-linecap="round" fill="none"/><path d="M66 30 Q70 18 72 12" stroke="#8B0000" stroke-width="4" stroke-linecap="round" fill="none"/><path d="M34 30 Q32 22 36 16" stroke="#ff3030" stroke-width="2" stroke-linecap="round" fill="none"/><path d="M66 30 Q68 22 64 16" stroke="#ff3030" stroke-width="2" stroke-linecap="round" fill="none"/>`;
const HAT_ANGEL     = `<ellipse cx="50" cy="22" rx="22" ry="5" fill="none" stroke="#ffd700" stroke-width="3"/><path d="M20 38 Q10 28 15 20 Q22 28 30 32" fill="#fff" opacity=".9"/><path d="M80 38 Q90 28 85 20 Q78 28 70 32" fill="#fff" opacity=".9"/>`;
const HAT_GHOST     = `<path d="M28 56 Q28 28 50 24 Q72 28 72 56 L65 50 L58 56 L50 50 L42 56 L35 50 Z" fill="#ddeeff" opacity=".9"/><rect x="28" y="24" width="44" height="32" rx="22" fill="#ddeeff" opacity=".85"/>`;
const HAT_ROBOT     = `<rect x="28" y="22" width="44" height="28" rx="6" fill="#3a3a4a"/><rect x="32" y="26" width="36" height="20" rx="4" fill="#2a2a3a"/><rect x="34" y="28" width="14" height="10" rx="2" fill="#00cfff" opacity=".8"/><rect x="52" y="28" width="14" height="10" rx="2" fill="#ff3030" opacity=".8"/><rect x="28" y="48" width="44" height="6" rx="2" fill="#3a3a4a"/><rect x="36" y="20" width="8" height="6" rx="2" fill="#555"/><rect x="56" y="20" width="8" height="6" rx="2" fill="#555"/>`;
const HAT_GLADIATOR = `<path d="M28 44 Q30 26 50 22 Q70 26 72 44" fill="#8B6914"/><path d="M28 44 L22 52 L24 54 L30 46" fill="#7a5810"/><path d="M72 44 L78 52 L76 54 L70 46" fill="#7a5810"/><rect x="26" y="42" width="48" height="7" rx="2" fill="#6a4808"/><path d="M40 28 Q50 22 60 28" stroke="#ffd700" stroke-width="2" fill="none"/>`;
const HAT_GUARD     = `<path d="M32 44 Q32 26 50 22 Q68 26 68 44 Z" fill="#556b2f"/><rect x="26" y="42" width="48" height="7" rx="2" fill="#3a4a1a"/><path d="M44 22 L50 16 L56 22" fill="#ffd700"/>`;
const HAT_RANGER    = `<path d="M22 46 Q26 30 50 26 Q74 30 78 46 Z" fill="#5c4a1e"/><rect x="20" y="44" width="60" height="7" rx="3" fill="#3c2a0e"/><path d="M35 36 Q50 30 65 36" fill="#4a3a10" stroke="#3c2a0e" stroke-width="1"/><circle cx="50" cy="30" r="3" fill="#8B4513"/>`;
const HAT_HUNTER    = `<path d="M26 46 Q28 30 50 26 Q72 30 74 46 Z" fill="#4a3010"/><rect x="22" y="44" width="56" height="7" rx="3" fill="#3a2008"/><path d="M35 32 L50 26 L65 32" fill="#2d1a00"/><path d="M44 18 Q50 14 56 18 Q50 22 44 18" fill="#8B4513"/>`;
const HAT_SORCERER  = `<polygon points="50,4 26,46 74,46" fill="#2a0044"/><rect x="20" y="44" width="60" height="8" rx="4" fill="#3a0066"/><circle cx="50" cy="4" r="5" fill="#ff44ff"/><path d="M38 28 Q44 22 50 28 Q56 22 62 28" stroke="#ff44ff" stroke-width="1.5" fill="none" opacity=".7"/>`;
const HAT_MONK      = `<path d="M32 46 Q32 30 50 26 Q68 30 68 46" fill="#cc6600"/><rect x="28" y="44" width="44" height="7" rx="2" fill="#aa4400"/><path d="M36 32 Q50 26 64 32" fill="none" stroke="#aa4400" stroke-width="2"/>`;
const HAT_ROGUE     = `<path d="M24 46 Q26 30 50 26 Q74 30 76 46 Z" fill="#1a1a2e"/><rect x="20" y="44" width="60" height="7" rx="3" fill="#111"/><path d="M28 38 Q50 32 72 38" fill="#222" stroke="#111" stroke-width="1"/><path d="M42 24 Q50 18 58 24" fill="#1a1a2e"/>`;
const HAT_THIEF     = `<path d="M30 46 Q32 34 50 30 Q68 34 70 46" fill="#2a1a00"/><rect x="26" y="44" width="48" height="7" rx="2" fill="#1a0e00"/><path d="M35 34 Q50 28 65 34 Q60 40 50 38 Q40 40 35 34" fill="#3a2a00"/>`;
const HAT_BARD      = `<path d="M24 46 Q26 28 50 24 Q74 28 76 46 Z" fill="#8B008B"/><rect x="20" y="44" width="60" height="7" rx="3" fill="#6a006a"/><path d="M68 30 Q76 22 74 18" stroke="#ffd700" stroke-width="3" stroke-linecap="round" fill="none"/><circle cx="74" cy="16" r="4" fill="#ffd700"/>`;
const HAT_ALIEN     = `<ellipse cx="50" cy="28" rx="26" ry="18" fill="#00440a" opacity=".9"/><ellipse cx="50" cy="28" rx="20" ry="14" fill="#006610" opacity=".9"/><ellipse cx="38" cy="18" rx="6" ry="9" fill="#00440a"/><ellipse cx="62" cy="18" rx="6" ry="9" fill="#00440a"/>`;
const HAT_ZOMBIE    = `<path d="M30 46 Q28 28 50 24 Q72 28 70 46 Z" fill="#2d4a00"/><rect x="26" y="44" width="48" height="7" rx="2" fill="#1a3000"/><path d="M35 30 Q36 24 40 26 M60 28 Q64 22 65 26" stroke="#5a7a00" stroke-width="2" fill="none"/><path d="M42 36 L44 32 M55 36 L53 30" stroke="#1a3000" stroke-width="2"/>`;
const HAT_DRAGON    = `<path d="M30 44 Q30 26 50 22 Q70 26 70 44" fill="#8B0000"/><path d="M30 34 Q20 22 22 14 Q28 22 34 28" fill="#8B0000"/><path d="M70 34 Q80 22 78 14 Q72 22 66 28" fill="#8B0000"/><rect x="26" y="42" width="48" height="7" rx="2" fill="#600000"/><path d="M40 24 Q50 18 60 24" stroke="#ffd700" stroke-width="2" fill="none"/>`;
const HAT_PILOT     = `<path d="M28 46 Q28 28 50 24 Q72 28 72 46 Z" fill="#1a2a3a"/><rect x="24" y="44" width="52" height="7" rx="2" fill="#111"/><rect x="32" y="28" width="36" height="18" rx="8" fill="#2a3a4a"/><rect x="34" y="30" width="32" height="14" rx="6" fill="#00cfff" opacity=".3"/><path d="M24 38 L30 36 M70 38 L76 36" stroke="#555" stroke-width="2"/>`;
const HAT_ENGINEER  = `<path d="M30 46 Q30 28 50 24 Q70 28 70 46 Z" fill="#3a3a00"/><rect x="26" y="44" width="48" height="7" rx="2" fill="#2a2a00"/><rect x="38" y="22" width="24" height="10" rx="2" fill="#5a5a00"/><rect x="44" y="16" width="4" height="8" fill="#888"/><rect x="52" y="16" width="4" height="8" fill="#888"/><circle cx="50" cy="26" r="3" fill="#ffd700"/>`;

// locked hats
const HAT_CROWN     = `<path d="M28 44 L34 26 L42 38 L50 20 L58 38 L66 26 L72 44 Z" fill="#ffd700" stroke="#cc9900" stroke-width="1"/><rect x="26" y="42" width="48" height="8" rx="3" fill="#cc9900"/><circle cx="50" cy="20" r="3" fill="#ff4444"/><circle cx="34" cy="26" r="2" fill="#4444ff"/><circle cx="66" cy="26" r="2" fill="#44ff44"/>`;
const HAT_MEDAL     = `<path d="M32 44 Q32 28 50 24 Q68 28 68 44" fill="#888"/><rect x="28" y="42" width="44" height="7" rx="2" fill="#666"/><circle cx="50" cy="30" r="10" fill="#ffd700" stroke="#cc9900" stroke-width="1.5"/><text x="50" y="34" text-anchor="middle" font-size="10" fill="#8B6914" font-weight="bold">1</text>`;
const HAT_MEDAL_5   = `<path d="M32 44 Q32 28 50 24 Q68 28 68 44" fill="#7a8a9a"/><rect x="28" y="42" width="44" height="7" rx="2" fill="#5a6a7a"/><circle cx="50" cy="30" r="10" fill="#c0d0ff" stroke="#8090cc" stroke-width="1.5"/><text x="50" y="34" text-anchor="middle" font-size="10" fill="#3040a0" font-weight="bold">5</text>`;
const HAT_QUILL     = `<path d="M26 46 Q28 30 50 26 Q72 30 74 46 Z" fill="#2a1a3a"/><rect x="22" y="44" width="56" height="7" rx="3" fill="#1a0a2a"/><path d="M60 22 Q72 10 76 6 Q74 16 66 26 Q64 28 60 26 Z" fill="#ddeeff"/><path d="M62 24 Q70 14 72 10" stroke="#aabbcc" stroke-width="1" fill="none"/>`;
const HAT_HEART     = `<path d="M30 46 Q30 28 50 24 Q70 28 70 46 Z" fill="#4a0020"/><rect x="26" y="44" width="48" height="7" rx="2" fill="#300010"/><path d="M50 36 Q44 28 38 30 Q34 32 36 38 Q38 44 50 50 Q62 44 64 38 Q66 32 62 30 Q56 28 50 36 Z" fill="#ff1a4a" transform="scale(0.45) translate(61, 12)"/>`;
const HAT_BOOK      = `<path d="M30 46 Q30 28 50 24 Q70 28 70 46 Z" fill="#1a3a5a"/><rect x="26" y="44" width="48" height="7" rx="2" fill="#0a2a4a"/><rect x="36" y="26" width="28" height="20" rx="2" fill="#c8a060"/><rect x="49" y="26" width="2" height="20" fill="#8B6914"/><path d="M38 30 L48 30 M38 34 L48 34 M38 38 L48 38" stroke="#8B6914" stroke-width="1"/>`;
const HAT_FIRE      = `<path d="M30 46 Q30 28 50 24 Q70 28 70 46 Z" fill="#3a1400"/><rect x="26" y="44" width="48" height="7" rx="2" fill="#2a0a00"/><path d="M50 24 Q44 16 46 10 Q50 16 54 10 Q56 16 58 12 Q56 20 60 18 Q56 26 50 24 Z" fill="#ff6600"/><path d="M50 24 Q46 18 48 14 Q50 18 52 14 Q52 20 54 18 Q52 24 50 24 Z" fill="#ffcc00"/>`;
const HAT_SKULL     = `<path d="M30 46 Q30 28 50 24 Q70 28 70 46 Z" fill="#1a1a1a"/><rect x="26" y="44" width="48" height="7" rx="2" fill="#111"/><ellipse cx="50" cy="30" rx="10" ry="10" fill="#ddd"/><ellipse cx="45" cy="28" rx="3" ry="4" fill="#1a1a1a"/><ellipse cx="55" cy="28" rx="3" ry="4" fill="#1a1a1a"/><path d="M44 37 L46 35 L48 37 L50 35 L52 37 L54 35 L56 37" stroke="#1a1a1a" stroke-width="1.5" fill="none"/>`;

// Build avatar SVG from components
const AVATAR_SVGS = {
  warrior:      mkSvg("#1a0a00","#3a1a00", FACE_FIERCE,  HAT_BERSERKER),
  knight:       mkSvg("#0a0a1a","#1a1a3a", FACE_STERN,   HAT_KNIGHT),
  berserker:    mkSvg("#1a0000","#3a0000", FACE_FIERCE,  HAT_BERSERKER),
  paladin:      mkSvg("#1a1400","#2a2400", FACE_CALM,    HAT_PALADIN),
  gladiator:    mkSvg("#1a0a00","#2a1500", FACE_FIERCE,  HAT_GLADIATOR),
  guard:        mkSvg("#0a1a00","#1a3000", FACE_STERN,   HAT_GUARD),
  mage:         mkSvg("#1a0030","#2a0050", FACE_WISE,    HAT_MAGE),
  wizard:       mkSvg("#0a0a2a","#0a1a4a", FACE_WISE,    HAT_WIZARD),
  druid:        mkSvg("#0a1a00","#1a3000", FACE_CALM,    HAT_DRUID),
  sorcerer:     mkSvg("#200030","#300050", FACE_FIERCE,  HAT_SORCERER),
  bard:         mkSvg("#200020","#380038", FACE_CALM,    HAT_BARD),
  monk:         mkSvg("#1a0a00","#2a1500", FACE_CALM,    HAT_MONK),
  ninja:        mkSvg("#0a0a0a","#1a1a1a", FACE_STERN,   HAT_NINJA),
  rogue:        mkSvg("#0a0a1a","#141428", FACE_STERN,   HAT_ROGUE),
  thief:        mkSvg("#1a0a00","#241400", FACE_STERN,   HAT_THIEF),
  spy:          mkSvg("#0a0a0a","#181818", FACE_CALM,    HAT_SPY),
  samurai:      mkSvg("#1a0000","#2a0808", FACE_STERN,   HAT_SAMURAI),
  archer:       mkSvg("#0a1400","#142000", FACE_CALM,    HAT_ARCHER),
  ranger:       mkSvg("#0a1a00","#142800", FACE_STERN,   HAT_RANGER),
  hunter:       mkSvg("#1a0a00","#281400", FACE_FIERCE,  HAT_HUNTER),
  pilot:        mkSvg("#000a1a","#001430", FACE_CALM,    HAT_PILOT),
  engineer:     mkSvg("#1a1400","#282000", FACE_CALM,    HAT_ENGINEER),
  cyborg:       mkSvg("#000a1a","#001428", FACE_GLOWING, HAT_CYBORG),
  robot:        mkSvg("#0a0a14","#141420", FACE_GLOWING, HAT_ROBOT),
  alien:        mkSvg("#000a00","#001400", FACE_GLOWING, HAT_ALIEN),
  zombie:       mkSvg("#0a1400","#101a00", FACE_DARK,    HAT_ZOMBIE),
  demon:        mkSvg("#1a0000","#2a0000", FACE_DARK,    HAT_DEMON),
  ghost:        mkSvg("#0a0a1a","#0a1428", FACE_CALM,    HAT_GHOST),
  angel:        mkSvg("#1a1400","#2a2800", FACE_CALM,    HAT_ANGEL),
  dragon:       mkSvg("#1a0000","#2a0808", FACE_FIERCE,  HAT_DRAGON),
  pirate:       mkSvg("#0a0a00","#1a1400", FACE_FIERCE,  HAT_PIRATE),
  viking:       mkSvg("#1a0a00","#2a1000", FACE_FIERCE,  HAT_VIKING),
  // locked
  rookie:       mkSvg("#001a10","#003020", FACE_CALM,    HAT_MEDAL),
  scout:        mkSvg("#000a1a","#001030", FACE_STERN,   HAT_MEDAL_5),
  veteran:      mkSvg("#1a1000","#2a2000", FACE_STERN,   HAT_MEDAL),
  legend:       mkSvg("#1a0a00","#2a1400", FACE_FIERCE,  HAT_CROWN),
  immortal:     mkSvg("#1a0030","#2a0050", FACE_FIERCE,  HAT_CROWN),
  godlike:      mkSvg("#1a1000","#ffd70022", FACE_GLOWING,HAT_CROWN),
  critic:       mkSvg("#0a0a2a","#141440", FACE_WISE,    HAT_QUILL),
  journalist:   mkSvg("#0a0a2a","#141440", FACE_WISE,    HAT_BOOK),
  fanboy:       mkSvg("#1a0010","#2a0020", FACE_CALM,    HAT_HEART),
  hater:        mkSvg("#1a0000","#2a0000", FACE_DARK,    HAT_SKULL),
  completionist:mkSvg("#1a1000","#2a2000", FACE_STERN,   HAT_CROWN),
  champion:     mkSvg("#1a0a00","#2a1400", FACE_FIERCE,  HAT_CROWN),
  dreamer:      mkSvg("#0a0a2a","#101040", FACE_CALM,    HAT_HEART),
  collector:    mkSvg("#001a10","#002a20", FACE_CALM,    HAT_BOOK),
  curator:      mkSvg("#0a0a2a","#14143a", FACE_WISE,    HAT_BOOK),
  speedrunner:  mkSvg("#1a0a00","#2a1000", FACE_FIERCE,  HAT_MEDAL),
  dropout:      mkSvg("#0a0a0a","#141414", FACE_DARK,    HAT_SKULL),
  devotee:      mkSvg("#1a0010","#2a0020", FACE_CALM,    HAT_HEART),
  pessimist:    mkSvg("#0a0a00","#141400", FACE_DARK,    HAT_SKULL),
  balanced:     mkSvg("#0a0a1a","#141428", FACE_CALM,    HAT_BOOK),
  explorer2:    mkSvg("#001a10","#003020", FACE_STERN,   HAT_MEDAL),
  wanderer:     mkSvg("#0a1400","#142000", FACE_CALM,    HAT_RANGER),
  nomad:        mkSvg("#1a0a00","#281000", FACE_STERN,   HAT_RANGER),
  hardcore:     mkSvg("#1a0000","#2a0000", FACE_FIERCE,  HAT_FIRE),
  perfectionist:mkSvg("#1a1400","#2a2000", FACE_WISE,    HAT_CROWN),
  retrogamer:   mkSvg("#0a0a1a","#101030", FACE_CALM,    HAT_MEDAL),
  indie:        mkSvg("#0a1a10","#102820", FACE_CALM,    HAT_QUILL),
  marathon:     mkSvg("#1a0a00","#2a1000", FACE_STERN,   HAT_FIRE),
  archivist:    mkSvg("#0a0a2a","#10103a", FACE_WISE,    HAT_BOOK),
  oracle:       mkSvg("#1a0030","#280050", FACE_GLOWING, HAT_CROWN),
  overlord:     mkSvg("#1a0000","#300000", FACE_DARK,    HAT_CROWN),
  phantom:      mkSvg("#0a0a1a","#0a1428", FACE_GLOWING, HAT_SKULL),
  titan:        mkSvg("#0a0a0a","#181818", FACE_FIERCE,  HAT_CROWN),
};

const FREE_AVATARS = [
  { id:"warrior",    label:"Warrior"    },
  { id:"knight",     label:"Knight"     },
  { id:"berserker",  label:"Berserker"  },
  { id:"paladin",    label:"Paladin"    },
  { id:"gladiator",  label:"Gladiator"  },
  { id:"guard",      label:"Guard"      },
  { id:"mage",       label:"Mage"       },
  { id:"wizard",     label:"Wizard"     },
  { id:"druid",      label:"Druid"      },
  { id:"sorcerer",   label:"Sorcerer"   },
  { id:"bard",       label:"Bard"       },
  { id:"monk",       label:"Monk"       },
  { id:"ninja",      label:"Ninja"      },
  { id:"rogue",      label:"Rogue"      },
  { id:"thief",      label:"Thief"      },
  { id:"spy",        label:"Spy"        },
  { id:"samurai",    label:"Samurai"    },
  { id:"archer",     label:"Archer"     },
  { id:"ranger",     label:"Ranger"     },
  { id:"hunter",     label:"Hunter"     },
  { id:"pilot",      label:"Pilot"      },
  { id:"engineer",   label:"Engineer"   },
  { id:"cyborg",     label:"Cyborg"     },
  { id:"robot",      label:"Robot"      },
  { id:"alien",      label:"Alien"      },
  { id:"zombie",     label:"Zombie"     },
  { id:"demon",      label:"Demon"      },
  { id:"ghost",      label:"Ghost"      },
  { id:"angel",      label:"Angel"      },
  { id:"dragon",     label:"Dragon"     },
  { id:"pirate",     label:"Pirate"     },
  { id:"viking",     label:"Viking"     },
];

// rarity: "silver" | "gold" | "diamond" | "legendary"
const LOCKED_AVATARS = [
  { id:"rookie",       label:"Rookie",        rarity:"silver",    hint:"Note ton 1er jeu",                          cond:(r,_) => Object.keys(r).length >= 1 },
  { id:"scout",        label:"Scout",         rarity:"silver",    hint:"Note 5 jeux",                               cond:(r,_) => Object.keys(r).length >= 5 },
  { id:"speedrunner",  label:"Speedrunner",   rarity:"silver",    hint:"Note 10 jeux",                              cond:(r,_) => Object.keys(r).length >= 10 },
  { id:"explorer2",    label:"Explorer",      rarity:"silver",    hint:"Ajoute 5 jeux à ta liste",                  cond:(_,s) => Object.keys(s).length >= 5 },
  { id:"dreamer",      label:"Dreamer",       rarity:"silver",    hint:"5 jeux en Envie de jouer",                  cond:(_,s) => Object.values(s).filter(x=>x==="wishlist").length >= 5 },
  { id:"hardcore",     label:"Hardcore",      rarity:"silver",    hint:"Abandonne 3 jeux",                          cond:(_,s) => Object.values(s).filter(x=>x==="dropped").length >= 3 },
  { id:"critic",       label:"Critic",        rarity:"silver",    hint:"Écris 3 critiques",                         cond:(r,_) => Object.values(r).filter(x=>x.comment?.length>10).length >= 3 },
  { id:"collector",    label:"Collector",     rarity:"silver",    hint:"Note 15 jeux",                              cond:(r,_) => Object.keys(r).length >= 15 },
  { id:"champion",     label:"Champion",      rarity:"gold",      hint:"Donne un 10/10 à un jeu",                   cond:(r,_) => Object.values(r).some(x=>x.rating===10) },
  { id:"completionist",label:"Completionist", rarity:"gold",      hint:"Termine 5 jeux",                            cond:(_,s) => Object.values(s).filter(x=>x==="completed").length >= 5 },
  { id:"veteran",      label:"Veteran",       rarity:"gold",      hint:"Note 25 jeux",                              cond:(r,_) => Object.keys(r).length >= 25 },
  { id:"fanboy",       label:"Fanboy",        rarity:"gold",      hint:"5 jeux notés 9 ou 10",                      cond:(r,_) => Object.values(r).filter(x=>x.rating>=9).length >= 5 },
  { id:"journalist",   label:"Journalist",    rarity:"gold",      hint:"Écris 10 critiques",                        cond:(r,_) => Object.values(r).filter(x=>x.comment?.length>10).length >= 10 },
  { id:"curator",      label:"Curator",       rarity:"gold",      hint:"15 jeux avec une critique",                 cond:(r,_) => Object.values(r).filter(x=>x.comment?.length>0).length >= 15 },
  { id:"balanced",     label:"Balanced",      rarity:"gold",      hint:"Note 20 jeux",                              cond:(r,_) => Object.keys(r).length >= 20 },
  { id:"pessimist",    label:"Pessimist",      rarity:"gold",     hint:"3 jeux notés 1 ou 2",                       cond:(r,_) => Object.values(r).filter(x=>x.rating<=2).length >= 3 },
  { id:"devotee",      label:"Devotee",       rarity:"gold",      hint:"3 jeux notés 10/10",                        cond:(r,_) => Object.values(r).filter(x=>x.rating===10).length >= 3 },
  { id:"archivist",    label:"Archivist",     rarity:"gold",      hint:"Note 30 jeux",                              cond:(r,_) => Object.keys(r).length >= 30 },
  { id:"wanderer",     label:"Wanderer",      rarity:"gold",      hint:"10 jeux dans ta liste",                     cond:(_,s) => Object.keys(s).length >= 10 },
  { id:"indie",        label:"Indie",         rarity:"diamond",   hint:"Note 35 jeux",                              cond:(r,_) => Object.keys(r).length >= 35 },
  { id:"marathon",     label:"Marathon",      rarity:"diamond",   hint:"Note 40 jeux",                              cond:(r,_) => Object.keys(r).length >= 40 },
  { id:"hater",        label:"Hater",         rarity:"diamond",   hint:"5 jeux notés 3 ou moins",                   cond:(r,_) => Object.values(r).filter(x=>x.rating<=3).length >= 5 },
  { id:"dropout",      label:"Dropout",       rarity:"diamond",   hint:"Abandonne 7 jeux",                          cond:(_,s) => Object.values(s).filter(x=>x==="dropped").length >= 7 },
  { id:"perfectionist",label:"Perfectionist", rarity:"diamond",   hint:"10 jeux notés 9 ou 10",                     cond:(r,_) => Object.values(r).filter(x=>x.rating>=9).length >= 10 },
  { id:"retrogamer",   label:"Retrogamer",    rarity:"diamond",   hint:"Note 50 jeux",                              cond:(r,_) => Object.keys(r).length >= 50 },
  { id:"nomad",        label:"Nomad",         rarity:"diamond",   hint:"20 jeux dans ta liste",                     cond:(_,s) => Object.keys(s).length >= 20 },
  { id:"phantom",      label:"Phantom",       rarity:"diamond",   hint:"Note 60 jeux",                              cond:(r,_) => Object.keys(r).length >= 60 },
  { id:"oracle",       label:"Oracle",        rarity:"legendary", hint:"10 critiques de plus de 50 caractères",     cond:(r,_) => Object.values(r).filter(x=>x.comment?.length>50).length >= 10 },
  { id:"overlord",     label:"Overlord",      rarity:"legendary", hint:"Note 75 jeux",                              cond:(r,_) => Object.keys(r).length >= 75 },
  { id:"titan",        label:"Titan",         rarity:"legendary", hint:"Note 100 jeux",                             cond:(r,_) => Object.keys(r).length >= 100 },
  { id:"legend",       label:"Legend",        rarity:"legendary", hint:"Note 150 jeux",                             cond:(r,_) => Object.keys(r).length >= 150 },
  { id:"immortal",     label:"Immortal",      rarity:"legendary", hint:"Note 200 jeux",                             cond:(r,_) => Object.keys(r).length >= 200 },
  { id:"godlike",      label:"Godlike",       rarity:"legendary", hint:"Note 300 jeux",                             cond:(r,_) => Object.keys(r).length >= 300 },
];

const RARITY = {
  silver:    { border:"#94a3b8", glow:"rgba(148,163,184,.5)", label:"Argent",   badge:"⚪" },
  gold:      { border:"#fbbf24", glow:"rgba(251,191,36,.5)",  label:"Or",       badge:"🟡" },
  diamond:   { border:"#67e8f9", glow:"rgba(103,232,249,.5)", label:"Diamant",  badge:"💎" },
  legendary: { border:"#ff6b35", glow:"rgba(255,107,53,.6)",  label:"Légendaire",badge:"🔥" },
};

const AvatarGallery = ({ avatarUrl, setAvatarUrl, userRatings, userStatus }) => {
  const [tab, setTab] = useState("free");
  const [hovered, setHovered] = useState(null);
  const list = tab === "free" ? FREE_AVATARS : LOCKED_AVATARS;

  return (
    <div style={{ marginBottom:16 }}>
      {/* Preview */}
      <div style={{ display:"flex", alignItems:"center", gap:14, marginBottom:16 }}>
        <div style={{ width:64, height:64, borderRadius:16, overflow:"hidden", border:"2px solid rgba(255,107,53,.5)", background:"rgba(255,255,255,.05)", flexShrink:0 }}>
          {avatarUrl
            ? <img src={avatarUrl} alt="avatar" style={{ width:"100%", height:"100%", objectFit:"cover" }} />
            : <div style={{ width:"100%", height:"100%", display:"flex", alignItems:"center", justifyContent:"center", fontSize:24 }}>👤</div>
          }
        </div>
        <div>
          <div style={{ color:"var(--c-text)", fontFamily:"var(--f-ui)", fontWeight:700, fontSize:13 }}>Avatar actuel</div>
          <div style={{ color:"var(--c-text-3)", fontSize:11, fontFamily:"var(--f-body)", marginTop:2 }}>Clique sur un avatar pour le sélectionner</div>
        </div>
      </div>

      {/* Tabs */}
      <div style={{ display:"flex", gap:4, marginBottom:12, background:"rgba(255,255,255,.04)", borderRadius:10, padding:4 }}>
        {[["free","🎮 Gratuits (32)"],["locked","🏆 Débloquables (33)"]].map(([id,label])=>(
          <button key={id} onClick={()=>setTab(id)}
            style={{ flex:1, padding:"7px 8px", borderRadius:8, border:tab===id?"1px solid rgba(255,107,53,.3)":"1px solid transparent", background:tab===id?"rgba(255,107,53,.1)":"transparent", color:tab===id?"#ffd166":"var(--c-text-3)", fontFamily:"var(--f-ui)", fontWeight:700, fontSize:12, cursor:"pointer", transition:"all .15s" }}>
            {label}
          </button>
        ))}
      </div>

      {/* Rarity legend (locked tab only) */}
      {tab === "locked" && (
        <div style={{ display:"flex", gap:8, flexWrap:"wrap", marginBottom:12 }}>
          {Object.entries(RARITY).map(([key, r]) => (
            <div key={key} style={{ display:"flex", alignItems:"center", gap:4, padding:"3px 9px", borderRadius:99, border:`1px solid ${r.border}22`, background:`${r.border}11` }}>
              <span style={{ fontSize:10 }}>{r.badge}</span>
              <span style={{ fontSize:10, fontFamily:"var(--f-ui)", fontWeight:700, color:r.border }}>{r.label}</span>
            </div>
          ))}
        </div>
      )}

      {/* Grid */}
      <div style={{ display:"grid", gridTemplateColumns:"repeat(4,1fr)", gap:10, maxHeight:340, overflowY:"auto", paddingRight:4 }}>
        {list.map(av => {
          const url = AVATAR_SVGS[av.id];
          const unlocked = tab === "free" || av.cond(userRatings, userStatus);
          const selected = avatarUrl === url;
          const r = av.rarity ? RARITY[av.rarity] : null;
          const isHov = hovered === av.id;
          const borderColor = selected ? "#ff6b35" : (r && unlocked) ? r.border : "rgba(255,255,255,.08)";
          const glowShadow = selected ? "0 0 18px rgba(255,107,53,.5)" : (r && unlocked && isHov) ? `0 0 18px ${r.glow}` : "none";

          return (
            <div key={av.id} style={{ display:"flex", flexDirection:"column", alignItems:"center", gap:4, cursor:unlocked?"pointer":"default", position:"relative" }}
              onClick={() => unlocked && setAvatarUrl(url)}
              onMouseEnter={() => setHovered(av.id)}
              onMouseLeave={() => setHovered(null)}>

              {/* Tooltip */}
              {isHov && (
                <div style={{ position:"absolute", bottom:"calc(100% + 8px)", left:"50%", transform:"translateX(-50%)", zIndex:99, pointerEvents:"none", minWidth:140, maxWidth:180 }}>
                  <div style={{ background:"#1a1025", border:`1px solid ${r ? r.border : "rgba(255,255,255,.15)"}`, borderRadius:10, padding:"9px 12px", boxShadow:`0 8px 32px rgba(0,0,0,.7), 0 0 16px ${r ? r.glow : "transparent"}` }}>
                    <div style={{ display:"flex", alignItems:"center", gap:5, marginBottom:5 }}>
                      {r && <span style={{ fontSize:12 }}>{r.badge}</span>}
                      <span style={{ fontFamily:"var(--f-display)", fontWeight:800, fontSize:12, color:r ? r.border : "#fff" }}>{av.label}</span>
                      {r && <span style={{ fontSize:9, fontFamily:"var(--f-ui)", fontWeight:700, color:r.border, marginLeft:"auto", opacity:.8 }}>{r.label}</span>}
                    </div>
                    <div style={{ fontSize:11, fontFamily:"var(--f-body)", color:"rgba(255,255,255,.55)", lineHeight:1.4 }}>
                      {unlocked ? "✅ Débloqué !" : `🔒 ${av.hint}`}
                    </div>
                  </div>
                  <div style={{ width:8, height:8, background:"#1a1025", border:`1px solid ${r ? r.border : "rgba(255,255,255,.15)"}`, borderTop:"none", borderLeft:"none", transform:"rotate(45deg)", margin:"-4px auto 0", position:"relative" }} />
                </div>
              )}

              {/* Avatar card */}
              <div style={{ position:"relative", borderRadius:12, overflow:"hidden",
                border: r && !selected ? `2px solid ${unlocked ? r.border : "rgba(255,255,255,.08)"}` : `2px solid ${selected ? "#ff6b35" : "rgba(255,255,255,.08)"}`,
                background: r ? `linear-gradient(135deg, #0d0a18, #1a1025)` : "#111",
                width:"100%", aspectRatio:"1",
                transition:"transform .15s, box-shadow .15s",
                transform: isHov && unlocked ? "scale(1.08)" : selected ? "scale(1.06)" : "scale(1)",
                boxShadow: glowShadow,
              }}>
                {/* Premium shimmer background for locked avatars */}
                {r && unlocked && (
                  <div style={{ position:"absolute", inset:0, background:`radial-gradient(circle at 30% 20%, ${r.border}18 0%, transparent 60%)`, pointerEvents:"none" }} />
                )}
                <img src={url} alt={av.label} style={{ width:"100%", height:"100%", display:"block", filter: !unlocked ? "grayscale(1) brightness(.25)" : "none", position:"relative", zIndex:1 }} loading="lazy" />
                {/* Lock overlay */}
                {!unlocked && (
                  <div style={{ position:"absolute", inset:0, display:"flex", flexDirection:"column", alignItems:"center", justifyContent:"center", gap:3, background:"rgba(0,0,0,.45)", zIndex:2 }}>
                    <span style={{ fontSize:16 }}>🔒</span>
                    {r && <span style={{ fontSize:8, fontFamily:"var(--f-ui)", fontWeight:700, color:r.border, letterSpacing:.5 }}>{r.label.toUpperCase()}</span>}
                  </div>
                )}
                {/* Selected dot */}
                {selected && (
                  <div style={{ position:"absolute", bottom:4, right:4, width:10, height:10, borderRadius:"50%", background:"#ff6b35", boxShadow:"0 0 8px #ff6b35", zIndex:3 }} />
                )}
              </div>

              <span style={{ fontSize:10, color: selected ? "#ffd166" : r && unlocked ? r.border : "rgba(255,255,255,.3)", fontFamily:"var(--f-ui)", fontWeight:700, textAlign:"center", letterSpacing:.3, transition:"color .15s" }}>
                {av.label}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
};

/* ── USERNAME EDIT ────────────────────────────────────────── */
/* ── SETTINGS MODAL ───────────────────────────────────────── */
const SettingsModal = ({ user, profileUsername, setProfileUsername, profileAvatar, setProfileAvatar, onClose, onDeleteAccount, userRatings, userStatus, t }) => {
  const [section, setSection]       = useState("profile");
  const [username, setUsername]     = useState(profileUsername);
  const [bio, setBio]               = useState("");
  const [avatarUrl, setAvatarUrl]   = useState(profileAvatar || "");
  const [isPublic, setIsPublic]     = useState(true);
  const [newEmail, setNewEmail]     = useState("");
  const [newPw, setNewPw]           = useState("");
  const [confirmPw, setConfirmPw]   = useState("");
  const [phone, setPhone]           = useState("");
  const [saving, setSaving]         = useState(false);
  const [msg, setMsg]               = useState(null); // { type: "ok"|"err", text }
  const [deleteConfirm, setDeleteConfirm] = useState("");
  const [nlOptIn, setNlOptIn]       = useState(false);
  const [nlSaved, setNlSaved]       = useState(null); // { optIn, since } as stored, null until loaded

  useEffect(() => {
    supabase.from("newsletter_consent").select("opted_in,consented_at").eq("user_id", user.id).maybeSingle()
      .then(({ data, error }) => {
        if (error) return;
        setNlOptIn(!!data?.opted_in);
        setNlSaved({ optIn: !!data?.opted_in, since: data?.opted_in ? data.consented_at : null });
      });
  }, [user.id]);

  useEffect(() => {
    setUsername(profileUsername);
    // Load extra profile data
    supabase.from("profiles").select("bio,avatar_url,is_public,phone").eq("id", user.id).maybeSingle()
      .then(({ data }) => {
        if (data) {
          setBio(data.bio || "");
          setAvatarUrl(data.avatar_url || "");
          setIsPublic(data.is_public !== false);
          // The phone now lives in the private auth metadata; profiles.phone is only read to migrate it.
          setPhone(user.user_metadata?.phone || data.phone || "");
        }
      });
  }, [user.id, profileUsername]);

  const flash = (type, text) => { setMsg({ type, text }); setTimeout(() => setMsg(null), 3500); };

  const saveProfile = async () => {
    setSaving(true);
    const uname = username.trim();
    if (!uname) { flash("err", t("settings_err_username")); setSaving(false); return; }
    if (uname.length > 30) { flash("err", "30 caractères maximum pour le pseudo."); setSaving(false); return; }
    // profiles is publicly readable: the phone number must not be stored there.
    const { error } = await supabase.from("profiles").upsert({ id: user.id, username: uname.replace(/[<>]/g, ""), bio: bio.trim().replace(/[<>]/g, "").slice(0, 300), avatar_url: avatarUrl, is_public: isPublic, phone: null });
    if (error) { console.error("saveProfile:", error); flash("err", "Erreur lors de l'enregistrement."); setSaving(false); return; }
    await supabase.auth.updateUser({ data: { username: uname, phone: phone.trim().slice(0, 30) || null } });
    setProfileUsername(uname);
    setProfileAvatar(avatarUrl);
    flash("ok", t("settings_saved"));
    setSaving(false);
  };

  const saveEmail = async () => {
    if (!newEmail) { flash("err", t("fillFields")); return; }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(newEmail)) { flash("err", t("invalidEmail")); return; }
    setSaving(true);
    const { error } = await supabase.auth.updateUser({ email: newEmail });
    if (error) flash("err", error.message);
    else flash("ok", t("settings_email_sent"));
    setSaving(false);
  };

  const savePassword = async () => {
    if (!newPw || !confirmPw) { flash("err", t("fillFields")); return; }
    if (newPw.length < 6) { flash("err", t("pwShort")); return; }
    if (newPw !== confirmPw) { flash("err", t("settings_err_pw_match")); return; }
    setSaving(true);
    const { error } = await supabase.auth.updateUser({ password: newPw });
    if (error) flash("err", error.message);
    else { flash("ok", t("settings_pw_saved")); setNewPw(""); setConfirmPw(""); }
    setSaving(false);
  };

  const savePrivacy = async () => {
    setSaving(true);
    const { error } = await supabase.from("profiles").upsert({ id: user.id, is_public: isPublic });
    let nlError = null;
    if (!error && nlSaved && nlOptIn !== nlSaved.optIn) {
      const { data, error: e } = await supabase.from("newsletter_consent")
        .upsert({ user_id: user.id, opted_in: nlOptIn, source: "profile", consent_version: NEWSLETTER_VERSION, banner_seen_at: new Date().toISOString() }, { onConflict: "user_id" })
        .select("opted_in,consented_at").maybeSingle();
      nlError = e;
      if (!e) setNlSaved({ optIn: !!data?.opted_in, since: data?.opted_in ? data.consented_at : null });
    }
    if (error || nlError) flash("err", "Erreur lors de l'enregistrement.");
    else flash("ok", t("settings_saved"));
    setSaving(false);
  };

  const deleteAccount = async () => {
    if (deleteConfirm !== "SUPPRIMER") { flash("err", t("settings_err_delete_confirm")); return; }
    if (!user?.id) return;
    setSaving(true);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session?.access_token) throw new Error("no session");
      const res = await fetch("/api/account/delete", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${session.access_token}` },
        body: JSON.stringify({ confirm: "SUPPRIMER" }),
      });
      if (!res.ok) throw new Error(`delete ${res.status}`);
      await supabase.auth.signOut().catch(() => {});
      onDeleteAccount();
      onClose();
    } catch(e) {
      console.error("deleteAccount:", e);
      flash("err", "Erreur lors de la suppression.");
      setSaving(false);
    }
  };

  const SECTIONS = [
    { id:"profile", icon:"👤", label:t("settings_tab_profile") },
    { id:"account", icon:"🔐", label:t("settings_tab_account") },
    { id:"privacy", icon:"🔒", label:t("settings_tab_privacy") },
    { id:"danger",  icon:"⚠️", label:t("settings_tab_danger") },
  ];

  const inputStyle = { width:"100%", background:"rgba(255,255,255,.05)", border:"1px solid rgba(255,255,255,.1)", borderRadius:10, color:"#fff", padding:"10px 14px", fontSize:14, fontFamily:"var(--f-ui)", outline:"none", boxSizing:"border-box", transition:"border-color .15s" };
  const labelStyle = { fontSize:11, color:"rgba(255,255,255,.35)", fontFamily:"var(--f-ui)", fontWeight:700, letterSpacing:1.5, textTransform:"uppercase", marginBottom:6, display:"block" };
  const fieldWrap  = { marginBottom:16 };

  return (
    <div onClick={onClose} style={{ position:"fixed", inset:0, zIndex:9999, background:"rgba(0,0,0,.85)", display:"flex", alignItems:"center", justifyContent:"center", padding:20, animation:"fadeIn .2s" }}>
      <div onClick={e=>e.stopPropagation()} style={{ width:"100%", maxWidth:600, maxHeight:"90vh", borderRadius:22, background:"var(--c-modal)", border:"1px solid var(--c-border)", overflow:"hidden", animation:"scaleIn .25s cubic-bezier(.34,1.3,.64,1)", boxShadow:"0 60px 120px rgba(0,0,0,.7)", display:"flex", flexDirection:"column" }}>

        {/* Top bar */}
        <div style={{ height:3, background:"#ff6b35", flexShrink:0 }} />

        {/* Header */}
        <div style={{ padding:"20px 24px 0", display:"flex", justifyContent:"space-between", alignItems:"center", flexShrink:0 }}>
          <h2 style={{ fontFamily:"var(--f-display)", fontWeight:800, fontSize:18, color:"var(--c-text)", margin:0 }}>{t("settings_title")}</h2>
          <button onClick={onClose} style={{ background:"var(--c-el)", border:"none", borderRadius:8, width:32, height:32, display:"flex", alignItems:"center", justifyContent:"center", color:"var(--c-text-3)", cursor:"pointer", fontSize:16 }}>✕</button>
        </div>

        <div style={{ display:"flex", flex:1, overflow:"hidden" }}>
          {/* Sidebar */}
          <div style={{ width:160, flexShrink:0, padding:"16px 12px", borderRight:"1px solid var(--c-border)", display:"flex", flexDirection:"column", gap:4 }}>
            {SECTIONS.map(s => (
              <button key={s.id} onClick={()=>setSection(s.id)}
                style={{ display:"flex", alignItems:"center", gap:10, padding:"10px 12px", borderRadius:10, background:section===s.id?"rgba(255,107,53,.12)":"transparent", border:section===s.id?"1px solid rgba(255,107,53,.25)":"1px solid transparent", color:section===s.id?"#ffd166":"var(--c-text-3)", fontSize:13, fontFamily:"var(--f-ui)", fontWeight:700, cursor:"pointer", textAlign:"left", transition:"all .15s", width:"100%" }}>
                <span>{s.icon}</span> {s.label}
              </button>
            ))}
          </div>

          {/* Content */}
          <div style={{ flex:1, padding:"20px 24px", overflowY:"auto" }}>

            {/* Flash message */}
            {msg && (
              <div style={{ marginBottom:16, padding:"10px 14px", borderRadius:10, fontSize:13, fontFamily:"var(--f-ui)", fontWeight:600, background:msg.type==="ok"?"rgba(74,222,128,.08)":"rgba(255,77,77,.08)", border:`1px solid ${msg.type==="ok"?"rgba(74,222,128,.2)":"rgba(255,77,77,.2)"}`, color:msg.type==="ok"?"#4ade80":"#ff6b6b" }}>
                {msg.type==="ok" ? "✓ " : "✕ "}{msg.text}
              </div>
            )}

            {/* ── PROFILE ── */}
            {section === "profile" && (
              <div>
                <div style={fieldWrap}>
                  <label style={labelStyle}>{t("settings_username")}</label>
                  <input style={inputStyle} value={username} onChange={e=>setUsername(e.target.value)}
                    onFocus={e=>e.target.style.borderColor="rgba(255,107,53,.5)"}
                    onBlur={e=>e.target.style.borderColor="rgba(255,255,255,.1)"} />
                </div>
                <div style={fieldWrap}>
                  <label style={labelStyle}>{t("settings_bio")}</label>
                  <textarea style={{ ...inputStyle, minHeight:80, resize:"vertical" }} value={bio} onChange={e=>setBio(e.target.value)}
                    placeholder={t("settings_bio_placeholder")}
                    onFocus={e=>e.target.style.borderColor="rgba(255,107,53,.5)"}
                    onBlur={e=>e.target.style.borderColor="rgba(255,255,255,.1)"} />
                </div>
                <div style={fieldWrap}>
                  <label style={labelStyle}>{t("settings_avatar")}</label>
                  <AvatarGallery avatarUrl={avatarUrl} setAvatarUrl={setAvatarUrl} userRatings={userRatings} userStatus={userStatus} />
                </div>
                <button onClick={saveProfile} disabled={saving} className="btn" style={{ width:"100%", justifyContent:"center", display:"flex", alignItems:"center", gap:8 }}>
                  {saving && <div className="spin" style={{ width:14, height:14, borderWidth:2 }} />}
                  {saving ? "…" : t("settings_save")}
                </button>
              </div>
            )}

            {/* ── ACCOUNT ── */}
            {section === "account" && (
              <div>
                <div style={{ marginBottom:24 }}>
                  <div style={{ fontSize:11, color:"rgba(255,255,255,.25)", fontFamily:"var(--f-ui)", marginBottom:16, padding:"10px 14px", background:"rgba(255,255,255,.03)", borderRadius:10, border:"1px solid rgba(255,255,255,.06)" }}>
                    {t("settings_current_email")} <span style={{ color:"#ffd166", fontWeight:700 }}>{user.email}</span>
                  </div>
                  <div style={fieldWrap}>
                    <label style={labelStyle}>{t("settings_new_email")}</label>
                    <input style={inputStyle} type="email" value={newEmail} onChange={e=>setNewEmail(e.target.value)} placeholder="nouvelle@email.com"
                      onFocus={e=>e.target.style.borderColor="rgba(255,107,53,.5)"}
                      onBlur={e=>e.target.style.borderColor="rgba(255,255,255,.1)"} />
                  </div>
                  <button onClick={saveEmail} disabled={saving} className="btn" style={{ width:"100%", justifyContent:"center", display:"flex", alignItems:"center", gap:8 }}>
                    {saving && <div className="spin" style={{ width:14, height:14, borderWidth:2 }} />}
                    {saving ? "…" : t("settings_change_email")}
                  </button>
                </div>

                <div style={{ height:1, background:"var(--c-border)", margin:"20px 0" }} />

                <div>
                  <div style={fieldWrap}>
                    <label style={labelStyle}>{t("settings_new_pw")}</label>
                    <input style={inputStyle} type="password" value={newPw} onChange={e=>setNewPw(e.target.value)} placeholder="••••••••"
                      onFocus={e=>e.target.style.borderColor="rgba(255,107,53,.5)"}
                      onBlur={e=>e.target.style.borderColor="rgba(255,255,255,.1)"} />
                  </div>
                  <div style={fieldWrap}>
                    <label style={labelStyle}>{t("settings_confirm_pw")}</label>
                    <input style={inputStyle} type="password" value={confirmPw} onChange={e=>setConfirmPw(e.target.value)} placeholder="••••••••"
                      onFocus={e=>e.target.style.borderColor="rgba(255,107,53,.5)"}
                      onBlur={e=>e.target.style.borderColor="rgba(255,255,255,.1)"} />
                  </div>
                  <button onClick={savePassword} disabled={saving} className="btn" style={{ width:"100%", justifyContent:"center", display:"flex", alignItems:"center", gap:8 }}>
                    {saving && <div className="spin" style={{ width:14, height:14, borderWidth:2 }} />}
                    {saving ? "…" : t("settings_change_pw")}
                  </button>
                </div>

                <div style={{ height:1, background:"var(--c-border)", margin:"20px 0" }} />

                <div style={fieldWrap}>
                  <label style={labelStyle}>{t("settings_phone")}</label>
                  <input style={inputStyle} type="tel" value={phone} onChange={e=>setPhone(e.target.value)} placeholder="+33 6 12 34 56 78"
                    onFocus={e=>e.target.style.borderColor="rgba(255,107,53,.5)"}
                    onBlur={e=>e.target.style.borderColor="rgba(255,255,255,.1)"} />
                  <div style={{ fontSize:11, color:"rgba(255,255,255,.2)", marginTop:6, fontFamily:"var(--f-ui)" }}>{t("settings_phone_hint")}</div>
                </div>
                <button onClick={saveProfile} disabled={saving} className="btn" style={{ width:"100%", justifyContent:"center", display:"flex", alignItems:"center", gap:8 }}>
                  {saving && <div className="spin" style={{ width:14, height:14, borderWidth:2 }} />}
                  {saving ? "…" : t("settings_save")}
                </button>
              </div>
            )}

            {/* ── PRIVACY ── */}
            {section === "privacy" && (
              <div>
                <div style={{ display:"flex", alignItems:"center", justifyContent:"space-between", padding:"16px 18px", background:"rgba(255,255,255,.03)", border:"1px solid rgba(255,255,255,.07)", borderRadius:12, marginBottom:16 }}>
                  <div>
                    <div style={{ color:"var(--c-text)", fontFamily:"var(--f-ui)", fontWeight:700, fontSize:14, marginBottom:3 }}>{t("settings_public_profile")}</div>
                    <div style={{ color:"var(--c-text-3)", fontSize:12, fontFamily:"var(--f-body)" }}>{t("settings_public_desc")}</div>
                  </div>
                  <button onClick={()=>setIsPublic(p=>!p)}
                    style={{ width:44, height:24, borderRadius:99, border:"none", cursor:"pointer", background:isPublic?"#ff6b35":"rgba(255,255,255,.1)", transition:"background .2s", position:"relative", flexShrink:0 }}>
                    <div style={{ position:"absolute", top:3, left:isPublic?22:3, width:18, height:18, borderRadius:99, background:"white", transition:"left .2s", boxShadow:"0 1px 4px rgba(0,0,0,.3)" }} />
                  </button>
                </div>
                {nlSaved && (
                  <div style={{ display:"flex", alignItems:"center", justifyContent:"space-between", gap:14, padding:"16px 18px", background:"rgba(255,255,255,.03)", border:"1px solid rgba(255,255,255,.07)", borderRadius:12, marginBottom:16 }}>
                    <div>
                      <div style={{ color:"var(--c-text)", fontFamily:"var(--f-ui)", fontWeight:700, fontSize:14, marginBottom:3 }}>Mail mensuel</div>
                      <div style={{ color:"var(--c-text-3)", fontSize:12, fontFamily:"var(--f-body)", lineHeight:1.5 }}>
                        Un mail le premier samedi du mois : tes jeux du mois et les sorties à venir.
                        {nlSaved.optIn && nlSaved.since && nlOptIn && <><br />Accepté le {frLongDate(nlSaved.since)}.</>}
                      </div>
                    </div>
                    <button onClick={()=>setNlOptIn(v=>!v)} role="switch" aria-checked={nlOptIn} aria-label="Mail mensuel"
                      style={{ width:44, height:24, borderRadius:99, border:"none", cursor:"pointer", background:nlOptIn?"#ff6b35":"rgba(255,255,255,.1)", transition:"background .2s", position:"relative", flexShrink:0 }}>
                      <div style={{ position:"absolute", top:3, left:nlOptIn?22:3, width:18, height:18, borderRadius:99, background:"white", transition:"left .2s", boxShadow:"0 1px 4px rgba(0,0,0,.3)" }} />
                    </button>
                  </div>
                )}
                <button onClick={savePrivacy} disabled={saving} className="btn" style={{ width:"100%", justifyContent:"center", display:"flex", alignItems:"center", gap:8 }}>
                  {saving && <div className="spin" style={{ width:14, height:14, borderWidth:2 }} />}
                  {saving ? "…" : t("settings_save")}
                </button>
              </div>
            )}

            {/* ── DANGER ZONE ── */}
            {section === "danger" && (
              <div>
                <div style={{ padding:"16px 18px", background:"rgba(255,77,77,.04)", border:"1px solid rgba(255,77,77,.15)", borderRadius:12, marginBottom:20 }}>
                  <div style={{ color:"#ff6b6b", fontFamily:"var(--f-display)", fontWeight:800, fontSize:15, marginBottom:6 }}>{t("settings_delete_title")}</div>
                  <div style={{ color:"rgba(255,255,255,.4)", fontSize:13, fontFamily:"var(--f-body)", lineHeight:1.6 }}>{t("settings_delete_desc")}</div>
                </div>
                <div style={fieldWrap}>
                  <label style={{ ...labelStyle, color:"rgba(255,100,100,.5)" }}>{t("settings_delete_confirm_label")}</label>
                  <input style={{ ...inputStyle, borderColor:"rgba(255,77,77,.2)" }} value={deleteConfirm} onChange={e=>setDeleteConfirm(e.target.value)} placeholder='SUPPRIMER'
                    onFocus={e=>e.target.style.borderColor="rgba(255,77,77,.5)"}
                    onBlur={e=>e.target.style.borderColor="rgba(255,77,77,.2)"} />
                </div>
                <button onClick={deleteAccount} disabled={saving || deleteConfirm !== "SUPPRIMER"}
                  style={{ width:"100%", padding:"12px", borderRadius:10, background:deleteConfirm==="SUPPRIMER"?"rgba(255,77,77,.15)":"rgba(255,255,255,.03)", border:`1px solid ${deleteConfirm==="SUPPRIMER"?"rgba(255,77,77,.4)":"rgba(255,255,255,.06)"}`, color:deleteConfirm==="SUPPRIMER"?"#ff6b6b":"rgba(255,255,255,.2)", fontFamily:"var(--f-display)", fontWeight:800, fontSize:14, cursor:deleteConfirm==="SUPPRIMER"?"pointer":"not-allowed", transition:"all .2s" }}>
                  {saving ? "…" : t("settings_delete_btn")}
                </button>
              </div>
            )}

          </div>
        </div>
      </div>
    </div>
  );
};

const UsernameEdit = ({ user, profileUsername, setProfileUsername, t }) => {
  const [uEdit, setUEdit] = useState(profileUsername);
  const [uSaved, setUSaved] = useState(false);
  useEffect(() => { setUEdit(profileUsername); }, [profileUsername]);
  const saveUsername = async () => {
    if (!uEdit.trim()) return;
    await supabase.from("profiles").upsert({ id: user.id, username: uEdit.trim() });
    await supabase.auth.updateUser({ data: { username: uEdit.trim() } });
    setProfileUsername(uEdit.trim());
    setUSaved(true);
    setTimeout(() => setUSaved(false), 2000);
  };
  return (
    <div style={{ marginBottom:28, background:"rgba(255,255,255,.02)", border:"1px solid rgba(255,255,255,.06)", borderRadius:14, padding:"16px 18px" }}>
      <div style={{ fontSize:13, color:"var(--c-text-3)", fontFamily:"var(--f-ui)", letterSpacing:0, marginBottom:10 }}>{t("pseudoLabel")}</div>
      <div style={{ display:"flex", gap:8, alignItems:"center" }}>
        <input value={uEdit} onChange={e=>setUEdit(e.target.value)} onKeyDown={e=>e.key==="Enter"&&saveUsername()}
          placeholder={t("pseudoPlaceholder")}
          style={{ flex:1, background:"rgba(255,255,255,.05)", border:"1px solid rgba(255,255,255,.1)", borderRadius:10, color:"#fff", padding:"9px 14px", fontSize:14, fontFamily:"var(--f-ui)", outline:"none", transition:"all .2s" }}
          onFocus={e=>{e.target.style.borderColor="rgba(255,107,53,.45)";e.target.style.boxShadow="0 0 0 3px rgba(255,107,53,.09)";}}
          onBlur={e=>{e.target.style.borderColor="rgba(255,255,255,.1)";e.target.style.boxShadow="none";}}
        />
        <button onClick={saveUsername} style={{ background:"rgba(255,107,53,.12)", border:"1px solid rgba(255,107,53,.28)", borderRadius:10, color:"#ff6b35", cursor:"pointer", fontSize:13, padding:"9px 18px", fontFamily:"var(--f-ui)", fontWeight:700, whiteSpace:"nowrap", transition:"all .18s" }}
          onMouseEnter={e=>{e.currentTarget.style.background="rgba(255,107,53,.22)";}}
          onMouseLeave={e=>{e.currentTarget.style.background="rgba(255,107,53,.12)";}}>
          {uSaved ? "✓" : t("editBtn")}
        </button>
      </div>
      {uSaved && <div style={{ color:"#ffd166", fontSize:12, marginTop:8, fontFamily:"var(--f-ui)" }}>{t("pseudoSaved")}</div>}
    </div>
  );
};

/* ── LEGAL MODAL ──────────────────────────────────────────── */
const LEGAL_CONTENT = {
  tos: {
    title: "Terms of Service",
    body: `Last updated: April 2026

1. ACCEPTANCE
By accessing JoystickLog you agree to these terms. If you do not agree, do not use the service.

2. SERVICE
JoystickLog is a free platform allowing users to rate, review and track video games. We reserve the right to modify or discontinue the service at any time.

3. USER ACCOUNTS
You are responsible for maintaining the confidentiality of your account. You must not create accounts via automated means or share misleading information.

4. USER CONTENT
You retain ownership of content you submit (reviews, ratings). By submitting content you grant JoystickLog a non-exclusive, royalty-free licence to display it. You must not post content that is illegal, abusive or infringing third-party rights.

5. GAME DATA
Game information (titles, covers, descriptions) is provided by IGDB (Internet Game Database) under their terms. JoystickLog is not responsible for inaccuracies in third-party data.

6. INTELLECTUAL PROPERTY
The JoystickLog name, logo and interface are the property of their respective owners. Unauthorized reproduction is prohibited.

7. LIMITATION OF LIABILITY
JoystickLog is provided "as is" without warranties. We shall not be liable for any indirect or consequential damages arising from use of the service.

8. GOVERNING LAW
These terms are governed by the laws of France. Any dispute shall be subject to the jurisdiction of French courts.

Contact: contact@joystick-log.com`,
  },
  privacy: {
    title: "Privacy Policy",
    body: `Last updated: December 2026

1. DATA COLLECTED
- Account data: email address, username (required for registration)
- Usage data: game ratings, reviews, wishlist and status entries you create
- Technical data: browser type, approximate timezone (for language detection)
We do not collect payment data. We do not sell your personal data.

2. HOW WE USE YOUR DATA
- Provide and improve the service
- Display your public profile and ratings to other users
- Send transactional emails (password reset, account confirmation, notifications you enabled)
- Send the monthly email, only if you asked for it (see section 5)
- If you joined through a friend's invite link: record who invited you. They only see how many people joined through their link, never who. No reward is attached.

3. DATA STORAGE
Your data is stored securely via Supabase (EU region). We apply industry-standard security measures.

4. THIRD-PARTY SERVICES
- IGDB / Twitch API: game data (no personal data shared)
- Google Translate API: synopsis translation (text only, no account data)
- Supabase: database and authentication
- Resend: delivery of transactional emails (email address, username)
- Brevo (Sendinblue SAS, France, EU servers): delivery of the monthly email (email address, username, and the content of that email)
- Cloudflare Turnstile: anti-bot check on the sign-up form

5. MONTHLY EMAIL
- What: one email a month, sent from the first Saturday of the month, with the games you rated the previous month and upcoming releases.
- Legal basis: your consent (GDPR art. 6.1.a). The box at sign-up is unticked by default; you can also opt in or out at any time in your profile, Privacy tab.
- Withdrawal: every email has an unsubscribe link that works in one click, without signing in. Gmail and Outlook's "Unsubscribe" button works too.
- What we keep: whether you agreed, the date and wording of your consent, the date you withdrew it, and the months the email was sent to you. This record is kept for as long as your account exists, so we can prove your consent, and deleted with your account.
- Brevo only receives what is needed to deliver the email and does not use it for its own purposes.

6. YOUR RIGHTS (GDPR)
You have the right to: access, rectify, delete your data, and object to processing. To exercise these rights contact us at: contact@joystick-log.com

7. COOKIES
We use only technically necessary cookies for session management. No advertising or tracking cookies.

8. CONTACT
Data controller: JoystickLog — contact@joystick-log.com`,
  },
  legal: {
    title: "Legal Notices",
    body: `PUBLISHER
JoystickLog
Contact: contact@joystick-log.com

HOSTING
Vercel Inc. — 340 Pine Street, Suite 701, San Francisco, CA 94104, USA
Supabase Inc. (database) — EU region servers

INTELLECTUAL PROPERTY
The JoystickLog platform, its design and original content are protected by copyright. Game data is provided by IGDB (Twitch Interactive, Inc.) under their API terms of service.

DISCLAIMER
JoystickLog makes no warranty as to the accuracy or completeness of game information sourced from IGDB. Users are responsible for the content they submit.

CONTACT
For any enquiry: contact@joystick-log.com`,
  },
};

const LegalModal = ({ type, onClose }) => {
  const content = LEGAL_CONTENT[type];
  if (!content) return null;
  return (
    <div className="legal-modal-overlay" onClick={onClose}>
      <div className="legal-modal" onClick={e=>e.stopPropagation()}>
        <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center", marginBottom:24 }}>
          <div style={{ fontFamily:"var(--f-display)", fontWeight:800, fontSize:22, color:"#fff" }}>{content.title}</div>
          <button onClick={onClose} style={{ background:"rgba(255,255,255,.06)", border:"1px solid rgba(255,255,255,.1)", borderRadius:8, color:"rgba(255,255,255,.5)", cursor:"pointer", width:32, height:32, display:"flex", alignItems:"center", justifyContent:"center", fontSize:16 }}>✕</button>
        </div>
        <pre style={{ whiteSpace:"pre-wrap", fontFamily:"var(--f-body)", fontSize:13, color:"rgba(255,255,255,.45)", lineHeight:1.85, margin:0 }}>{content.body}</pre>
      </div>
    </div>
  );
};

/* ── PUBLIC PROFILE ───────────────────────────────────────── */
const PublicProfile = ({ username, onClose, onGameClick, currentUser, currentUserDisplay, t }) => {
  const [ratings, setRatings] = useState([]);
  const [statuses, setStatuses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [targetUid, setTargetUid] = useState(null);
  const [isFollowing, setIsFollowing] = useState(false);
  const [followLoading, setFollowLoading] = useState(false);
  const [followerCount, setFollowerCount] = useState(0);
  const [followingCount, setFollowingCount] = useState(0);
  const [bio, setBio] = useState("");

  const [isPrivate, setIsPrivate] = useState(false);
  const [pioneerCount, setPioneerCount] = useState(0);

  useEffect(() => {
    if (!username) return;
    let alive = true;
    setLoading(true); setIsPrivate(false);
    (async () => {
      // Resolve the account from profiles (the source of truth); ratings.user_display is
      // only a fallback for old accounts that never saved a profile.
      const { data: prof } = await supabase.from('profiles').select('id,bio,is_public').eq('username', username).limit(1).maybeSingle();
      let uid = prof?.id || null;
      if (!uid) {
        const { data: one } = await supabase.from('ratings').select('user_id').eq('user_display', username).limit(1);
        uid = one?.[0]?.user_id || null;
      }
      if (!alive) return;
      setTargetUid(uid);
      setBio(prof?.bio || "");
      if (!uid) { setRatings([]); setLoading(false); return; }
      if (prof && prof.is_public === false && currentUser?.id !== uid) {
        setIsPrivate(true); setRatings([]); setLoading(false); return;
      }
      const { data: rData } = await supabase.from('ratings').select('*').eq('user_id', uid)
        .order('updated_at', { ascending: false }).limit(100);
      if (!alive) return;
      setRatings(rData || []);
      setPioneerCount(0);
      pioneerGameIds(supabase, uid, (rData || []).map(r => r.game_id))
        .then(ids => { if (alive) setPioneerCount(ids?.length || 0); }).catch(() => {});
      {
          supabase.from('game_status').select('*').eq('user_id', uid)
            .then(({ data: sData }) => { if (alive) { setStatuses(sData || []); setLoading(false); } });
          supabase.from('follows').select('id', { count: 'exact', head: true }).eq('following_id', uid)
            .then(({ count }) => { if (alive) setFollowerCount(count || 0); });
          supabase.from('follows').select('id', { count: 'exact', head: true }).eq('follower_id', uid)
            .then(({ count }) => { if (alive) setFollowingCount(count || 0); });
          if (currentUser) {
            supabase.from('follows').select('id').eq('follower_id', currentUser.id).eq('following_id', uid).maybeSingle()
              .then(({ data }) => { if (alive) setIsFollowing(!!data); });
          }
      }
    })().catch(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [username, currentUser]);

  const toggleFollow = async () => {
    if (!currentUser || !targetUid || targetUid === currentUser.id) return;
    setFollowLoading(true);
    if (isFollowing) {
      const { error } = await supabase.from('follows').delete().eq('follower_id', currentUser.id).eq('following_id', targetUid);
      if (error) { console.error("unfollow:", error); setFollowLoading(false); return; }
      setIsFollowing(false);
      setFollowerCount(p => Math.max(0, p - 1));
    } else {
      const { error } = await supabase.from('follows').insert({ follower_id: currentUser.id, following_id: targetUid, follower_display: currentUserDisplay, following_display: username });
      if (error) { console.error("follow:", error); setFollowLoading(false); return; }
      setIsFollowing(true);
      setFollowerCount(p => p + 1);
      supabase.from('notifications').insert({ user_id: targetUid, type: 'follow', from_user_id: currentUser.id, from_user: currentUserDisplay }).then(() => {});
      supabase.auth.getSession().then(({ data: { session } }) => {
        if (!session) return;
        fetch("/api/notify-email", {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${session.access_token}` },
          body: JSON.stringify({ type: "follow", to_user_id: targetUid }),
        }).catch(() => {});
      });
    }
    setFollowLoading(false);
  };

  const initials = username ? username.slice(0,2).toUpperCase() : "??";
  const avgRating = ratings.length ? (ratings.reduce((s,r)=>s+r.rating,0)/ratings.length).toFixed(1) : "—";
  const completed = statuses.filter(s=>s.status==="completed").length;
  const playing   = statuses.filter(s=>s.status==="playing").length;
  const reviews   = ratings.filter(r=>r.comment?.length > 0);

  const BADGE_COLOR = ["#ff6b35","#ffd166","#a78bfa","#34d399","#60a5fa","#f472b6","#fb923c","#4ade80"];
  const col = BADGE_COLOR[username ? username.charCodeAt(0) % BADGE_COLOR.length : 0];

  return (
    <div style={{ position:"fixed", inset:0, background:"var(--c-bg)", zIndex:9000, overflowY:"auto", overscrollBehavior:"contain", animation:"fadeIn .2s ease" }}
      onClick={onClose}>
      <div style={{ maxWidth:780, margin:"0 auto", padding:"40px 20px 80px" }} onClick={e=>e.stopPropagation()}>

        {/* Close */}
        <button onClick={onClose} style={{ background:"rgba(255,255,255,.06)", border:"1px solid rgba(255,255,255,.1)", borderRadius:10, color:"rgba(255,255,255,.5)", cursor:"pointer", padding:"8px 16px", fontFamily:"var(--f-ui)", fontWeight:700, fontSize:12, marginBottom:32, display:"flex", alignItems:"center", gap:6 }}>
          ← {t("home")}
        </button>

        {/* Header */}
        <div style={{ display:"flex", alignItems:"center", gap:24, marginBottom:36, flexWrap:"wrap" }}>
          <div style={{ width:72, height:72, borderRadius:20, background:col, display:"flex", alignItems:"center", justifyContent:"center", fontFamily:"var(--f-display)", fontWeight:800, fontSize:26, color:"#fff", flexShrink:0, boxShadow:`0 0 32px ${col}44` }}>{initials}</div>
          <div style={{ flex:1 }}>
            <div style={{ fontFamily:"var(--f-display)", fontWeight:800, fontSize:28, color:"#fff", letterSpacing:"-.5px" }}>{username}</div>
            <div style={{ display:"flex", alignItems:"center", gap:12, marginTop:4 }}>
              <div style={{ fontSize:12, color:"rgba(255,255,255,.28)", fontFamily:"var(--f-ui)" }}>{t("player")}</div>
              <div style={{ fontSize:12, color:"rgba(255,255,255,.35)", fontFamily:"var(--f-ui)" }}>· <span style={{ color:col, fontWeight:700 }}>{followerCount}</span> abonné{followerCount !== 1 ? "s" : ""}</div>
            </div>
            {pioneerCount > 0 && !isPrivate && (
              <div style={{ display:"flex", alignItems:"center", gap:8, marginTop:8, fontSize:12, color:"rgba(255,255,255,.5)", fontFamily:"var(--f-ui)" }}>
                <PioneerBadge size="md" /> sur {pioneerCount} jeu{pioneerCount > 1 ? "x" : ""}
              </div>
            )}
            {bio && (
              <div style={{ fontSize:13, color:"rgba(255,255,255,.45)", fontFamily:"var(--f-body)", marginTop:8, lineHeight:1.6, maxWidth:420 }}>{bio}</div>
            )}
          </div>
          {currentUser && targetUid && targetUid !== currentUser.id && (
            <button onClick={toggleFollow} disabled={followLoading}
              style={{ padding:"9px 22px", borderRadius:11, fontFamily:"var(--f-ui)", fontWeight:700, fontSize:13, cursor:"pointer", transition:"all .2s",
                background: isFollowing ? "rgba(255,255,255,.06)" : "#ff6b35",
                border: isFollowing ? "1px solid rgba(255,255,255,.12)" : "none",
                color: isFollowing ? "rgba(255,255,255,.5)" : "#0a0600",
                opacity: followLoading ? 0.6 : 1 }}>
              {followLoading ? "…" : isFollowing ? "✓ Abonné" : "+ Suivre"}
            </button>
          )}
        </div>

        {/* Stats */}
        <div style={{ display:"grid", gridTemplateColumns:"repeat(4,1fr)", gap:10, marginBottom:36 }}>
          {[
            { n: ratings.length,  l: t("gamesRated") },
            { n: avgRating,       l: t("avgRating") },
            { n: followerCount,   l: "Abonnés" },
            { n: followingCount,  l: "Abonnements" },
          ].map(s => (
            <div key={s.l} style={{ background:"rgba(255,255,255,.025)", border:"1px solid rgba(255,255,255,.07)", borderRadius:14, padding:"16px 18px", textAlign:"center" }}>
              <div style={{ fontFamily:"var(--f-display)", fontWeight:800, fontSize:22, color:col, lineHeight:1, marginBottom:4 }}>{loading ? "…" : s.n}</div>
              <div style={{ fontSize:10, color:"rgba(255,255,255,.25)", fontFamily:"var(--f-ui)", fontWeight:700, letterSpacing:1, textTransform:"uppercase" }}>{s.l}</div>
            </div>
          ))}
        </div>

        {/* Coups de cœur */}
        {ratings.filter(r => r.rating >= 8).length > 0 && (
          <div style={{ marginBottom:36 }}>
            <div style={{ fontSize:13, color:"var(--c-text-3)", fontWeight:500, fontFamily:"var(--f-ui)", letterSpacing:0, marginBottom:14 }}>Coups de cœur</div>
            <div style={{ display:"flex", flexWrap:"wrap", gap:8 }}>
              {ratings.filter(r => r.rating >= 8).slice(0,12).map(r => (
                <div key={r.game_id} onClick={()=>{ if(r.game_cover) onGameClick({ id:r.game_id, title:r.game_title, cover:r.game_cover, platform:null, year:"—", genre:null, rating:null, reviews:0, tags:[], summary:"", allPlatforms:[], videoId:null }); }}
                  style={{ width:58, height:78, borderRadius:10, overflow:"hidden", background:"rgba(255,255,255,.05)", cursor:r.game_cover?"pointer":"default", position:"relative", flexShrink:0, border:"2px solid rgba(255,107,53,.3)" }}>
                  {r.game_cover && <img src={r.game_cover} alt={r.game_title} style={{ width:"100%", height:"100%", objectFit:"cover" }} />}
                  <div style={{ position:"absolute", bottom:2, right:2, background:`${rc(r.rating)}cc`, borderRadius:4, padding:"1px 5px", fontSize:9, fontFamily:"var(--f-display)", fontWeight:800, color:"#fff" }}>{r.rating}</div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Recent games grid */}
        {ratings.length > 0 && (
          <div style={{ marginBottom:36 }}>
            <div style={{ fontSize:13, color:"var(--c-text-3)", fontWeight:500, fontFamily:"var(--f-ui)", letterSpacing:0, marginBottom:14 }}>{currentUser?.id === targetUid ? t("myRatings") : "Ses notes"}</div>
            <div style={{ display:"flex", flexWrap:"wrap", gap:8 }}>
              {ratings.slice(0,18).map(r => (
                <div key={r.game_id} onClick={()=>{ if(r.game_cover) onGameClick({ id:r.game_id, title:r.game_title, cover:r.game_cover, platform:null, year:"—", genre:null, rating:null, reviews:0, tags:[], summary:"", allPlatforms:[], videoId:null }); }}
                  style={{ width:52, height:72, borderRadius:8, overflow:"hidden", background:"rgba(255,255,255,.05)", cursor:r.game_cover?"pointer":"default", position:"relative", flexShrink:0, border:"1px solid rgba(255,255,255,.07)" }}>
                  {r.game_cover && <img src={r.game_cover} alt={r.game_title} style={{ width:"100%", height:"100%", objectFit:"cover" }} />}
                  <div style={{ position:"absolute", bottom:2, right:2, background:`${rc(r.rating)}cc`, borderRadius:4, padding:"1px 5px", fontSize:9, fontFamily:"var(--f-display)", fontWeight:800, color:"#fff" }}>{r.rating}</div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Reviews */}
        {reviews.length > 0 && (
          <div>
            <div style={{ fontSize:13, color:"var(--c-text-3)", fontWeight:500, fontFamily:"var(--f-ui)", letterSpacing:0, marginBottom:14 }}>Ses avis</div>
            <div style={{ display:"flex", flexDirection:"column", gap:12 }}>
              {reviews.slice(0,8).map(r => (
                <div key={r.game_id} style={{ background:"rgba(255,255,255,.022)", border:"1px solid rgba(255,255,255,.07)", borderRadius:14, padding:"14px 16px" }}>
                  <div style={{ display:"flex", alignItems:"center", gap:10, marginBottom:8 }}>
                    {r.game_cover && <img src={r.game_cover} alt="" style={{ width:32, height:42, borderRadius:6, objectFit:"cover" }} />}
                    <div>
                      <div style={{ fontFamily:"var(--f-ui)", fontWeight:700, fontSize:13, color:"rgba(255,255,255,.8)" }}>{r.game_title}</div>
                      <span style={{ background:`${rc(r.rating)}18`, border:`1px solid ${rc(r.rating)}40`, borderRadius:5, padding:"1px 8px", fontSize:11, color:rc(r.rating), fontFamily:"var(--f-display)", fontWeight:800 }}>{r.rating}/10</span>
                    </div>
                  </div>
                  <p style={{ color:"rgba(255,255,255,.42)", fontSize:13, lineHeight:1.7, fontFamily:"var(--f-body)", margin:0 }}>“{r.comment}”</p>
                </div>
              ))}
            </div>
          </div>
        )}

        {!loading && isPrivate && (
          <div style={{ textAlign:"center", padding:"60px 0", color:"var(--c-text-3)", fontFamily:"var(--f-ui)", fontSize:15 }}>Ce profil est privé.</div>
        )}
        {!loading && !isPrivate && ratings.length === 0 && (
          <div style={{ textAlign:"center", padding:"60px 0", color:"var(--c-text-3)", fontFamily:"var(--f-ui)", fontSize:15 }}>Aucune note publiée</div>
        )}
      </div>
    </div>
  );
};

/* ── ACTIVITY ITEM ────────────────────────────────────────── */
const ActivityItem = ({ item, onClick, onUserClick }) => {
  const col = rc(item.rating);
  const game = { id: item.game_id, title: item.game_title, cover: item.game_cover, platform:null, year:"—", genre:null, rating:null, reviews:0, tags:[], summary:"", videoId:null };
  return (
    <div onClick={()=>onClick(game)}
      onMouseDown={ev=>{ if(ev.button===1){ ev.preventDefault(); window.open(`${window.location.origin}?game=${item.game_id}`,'_blank'); } }}
      style={{ display:"flex", gap:12, alignItems:"center", padding:"12px 14px", borderRadius:12, background:"rgba(255,255,255,.02)", border:"1px solid rgba(255,255,255,.04)", cursor:"pointer", transition:"all .18s" }}
      onMouseEnter={e=>{e.currentTarget.style.background="rgba(255,107,53,.04)";e.currentTarget.style.borderColor="rgba(255,107,53,.12)";}}
      onMouseLeave={e=>{e.currentTarget.style.background="rgba(255,255,255,.02)";e.currentTarget.style.borderColor="rgba(255,255,255,.04)";}}>
      <div style={{ width:36, height:48, borderRadius:7, overflow:"hidden", flexShrink:0, background:"rgba(255,255,255,.06)" }}>
        {item.game_cover && <img src={item.game_cover} alt="" loading="lazy" style={{ width:"100%", height:"100%", objectFit:"cover" }} />}
      </div>
      <div style={{ flex:1, minWidth:0 }}>
        <div style={{ display:"flex", alignItems:"center", gap:8, marginBottom:3 }}>
          <span onClick={e=>{e.stopPropagation();if(item.user_display)onUserClick(item.user_display);}} style={{ fontWeight:700, fontSize:12, color:"var(--accent-2)", fontFamily:"var(--f-ui)", cursor:item.user_display?"pointer":"default", textDecoration:"none" }}
            onMouseEnter={e=>{if(item.user_display)e.currentTarget.style.textDecoration="underline";}}
            onMouseLeave={e=>{e.currentTarget.style.textDecoration="none";}}>
            {item.user_display || "Joueur"}
          </span>
          <span style={{ fontSize:11, color:"rgba(255,255,255,.2)", fontFamily:"var(--f-body)" }}>{timeAgo(item.updated_at)}</span>
        </div>
        <div style={{ fontSize:12, color:"rgba(255,255,255,.65)", fontFamily:"var(--f-ui)", fontWeight:600, overflow:"hidden", textOverflow:"ellipsis", whiteSpace:"nowrap" }}>{item.game_title}</div>
        {item.comment && <div style={{ fontSize:11, color:"rgba(255,255,255,.25)", fontStyle:"italic", marginTop:2, overflow:"hidden", textOverflow:"ellipsis", whiteSpace:"nowrap" }}>“{item.comment}”</div>}
      </div>
      <div style={{ flexShrink:0, background:`${col}18`, border:`1px solid ${col}44`, borderRadius:8, padding:"4px 10px", textAlign:"center" }}>
        <div style={{ fontFamily:"var(--f-display)", fontWeight:800, fontSize:16, color:col, lineHeight:1 }}>{item.rating}</div>
      </div>
    </div>
  );
};

/* ═══════════════════════════════════════════════════════════
   MAIN
═══════════════════════════════════════════════════════════ */
export default function HomeClient({ initialSections = null, initialNews = [], initialCommunityStats = null }) {
  const [lang, setLang] = useState("fr");
  useEffect(() => { setLang(detectLang()); }, []);

  // Register service worker for PWA
  useEffect(() => {
    if (typeof window !== "undefined" && "serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => {});
    }
  }, []);
  const t = useCallback(key => (TRANSLATIONS[lang]?.[key] ?? TRANSLATIONS.fr[key] ?? key), [lang]);

  const [tab, setTab]           = useState("home");
  const [selected, setSelected] = useState(null);
  const [user, setUser]         = useState(null);
  const [showAuth, setShowAuth] = useState(false);
  const [authMode, setAuthMode] = useState("login");
  const [authChecked, setAuthChecked] = useState(false);
  const [rateIntent, setRateIntent] = useState(null); // game id to bring the visitor back to, to rate it
  const signedUpRef = useRef(false);
  const [showPlayingPrompt, setShowPlayingPrompt] = useState(false);
  const [ratingsLoaded, setRatingsLoaded] = useState(false);
  const [showOnboarding, setShowOnboarding] = useState(false);
  const [nlBanner, setNlBanner] = useState(false);
  const [myPioneerCount, setMyPioneerCount] = useState(0);
  const [awaitingGames, setAwaitingGames] = useState([]);
  const [userRatings, setUserRatings]     = useState({});
  const [userStatus, setUserStatus]       = useState({});
  const [ratedGamesList, setRatedGamesList] = useState([]);

  const [topGames, setTopGames]         = useState(() => fmtList(initialSections?.top, true));
  const [yearGames, setYearGames]       = useState(() => fmtList(initialSections?.yearBest, true));
  const [loadingTop, setLoadingTop]     = useState(!initialSections?.yearBest?.length);
  const [searchQ, setSearchQ]           = useState("");
  const [suggestions, setSuggestions]   = useState([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [suggLoading, setSuggLoading]   = useState(false);
  const suggRef = useRef(null);
  const [platFilter, setPlatFilter]     = useState("Tous");
  const [exploreGames, setExploreGames] = useState([]);
  const [loadingEx, setLoadingEx]       = useState(true);
  const [loadingMoreEx, setLoadingMoreEx] = useState(false);
  const [exploreOffset, setExploreOffset] = useState(0);
  const [hasMoreEx, setHasMoreEx]         = useState(true);
  const sentinelRef = useRef(null);
  const platScrollRef = useRef(null);
  const scrollPlat = dir => platScrollRef.current?.scrollBy({ left: dir * 220, behavior:"smooth" });
  // Refs for IntersectionObserver callbacks (avoid recreating observer on every state change)
  const hasMoreExRef     = useRef(true);
  const loadingExRef     = useRef(true);
  const loadingMoreExRef = useRef(false);
  const exploreOffsetRef = useRef(0);
  const searchQRef       = useRef("");
  const platFilterRef    = useRef("Tous");
  const [activeTags, setActiveTags]         = useState([]);
  const [discoGames, setDiscoGames]         = useState([]);
  const [loadingDisco, setLoadingDisco]     = useState(false);
  const [loadingMoreDisco, setLoadingMoreDisco] = useState(false);
  const [discoOffset, setDiscoOffset]       = useState(0);
  const [hasMoreDisco, setHasMoreDisco]     = useState(true);
  const discoSentinelRef = useRef(null);
  // Refs for discover observer
  const hasMoreDiscoRef     = useRef(true);
  const loadingDiscoRef     = useRef(false);
  const loadingMoreDiscoRef = useRef(false);
  const discoOffsetRef      = useRef(0);
  const activeTagsRef       = useRef([]);
  const [wishlistGames, setWishlistGames] = useState([]);
  const [playingGames, setPlayingGames]   = useState([]);
  const [scrollToReview, setScrollToReview] = useState(false);
  const [profileUsername, setProfileUsername] = useState("");
  const [profileAvatar, setProfileAvatar]     = useState("");
  const [trendingGames, setTrendingGames] = useState(() => fmtList(initialSections?.trending));
  const [upcomingGames, setUpcomingGames] = useState(() => fmtList(initialSections?.upcoming));
  const [newsItems, setNewsItems] = useState(initialNews);
  const [newsLoading, setNewsLoading] = useState(initialNews.length === 0);
  const [newsIdx, setNewsIdx] = useState(0);
  const [newsVisible, setNewsVisible] = useState(true);
  const newsScrollRef = useRef(null);
  const newsPausedRef = useRef(false);
  const [gemGames, setGemGames]           = useState(() => fmtList(initialSections?.gems));
  const [communityStats, setCommunityStats] = useState(initialCommunityStats);
  const [activityFeed, setActivityFeed]     = useState([]);
  const [popularGames, setPopularGames]     = useState([]);
  const [userLists, setUserLists]           = useState([]);
  const [showCreateList, setShowCreateList] = useState(false);
  const [newListName, setNewListName]       = useState("");
  const [showResetPw, setShowResetPw]       = useState(false);
  const [showSettings, setShowSettings]     = useState(false);
  const [legalModal, setLegalModal]         = useState(null);
  const [publicProfile, setPublicProfile]   = useState(null);
  const [notifications, setNotifications]   = useState([]);
  const [showNotifs, setShowNotifs]         = useState(false);
  const [topReviews, setTopReviews]         = useState([]);
  const [topReviewMyLikes, setTopReviewMyLikes] = useState(new Set());
  const [profileRecs, setProfileRecs]       = useState([]);
  const notifRef = useRef(null);
  const profCollectionRef = useRef(null);
  const profListRef = useRef(null);
  const profWishRef = useRef(null);
  const profPlayingRef = useRef(null);

  /* ── Theme tokens ─── */
  const th = {
    bg:"#0c0b10", bgNav:"rgba(12,11,16,.86)", bgModal:"#131020",
    bgInput:"rgba(255,255,255,.03)", bgEl:"rgba(255,255,255,.018)",
    text:"#ddd8d2", textHigh:"#ffffff", textMid:"rgba(255,255,255,.66)",
    textLow:"rgba(255,255,255,.5)", textFaint:"rgba(255,255,255,.3)",
    border:"rgba(255,255,255,.065)", borderS:"rgba(255,255,255,.048)",
  };


  /* ── URL state: restore tab + game on load, sync on change ── */
  const openUserProfile = (uname) => {
    setPublicProfile(uname);
    const params = new URLSearchParams(window.location.search);
    params.set('user', uname);
    window.history.pushState({}, '', `?${params.toString()}`);
  };

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const refParam = cleanRef(params.get('ref'));
    if (params.has('ref')) {
      if (refParam) saveRef(refParam);
      params.delete('ref');
      const q = params.toString();
      window.history.replaceState({}, '', q ? `?${q}` : window.location.pathname);
    }
    const tabParam = params.get('tab');
    if (tabParam && ['home','explore','discover','profile'].includes(tabParam)) setTab(tabParam);
    let gameId = params.get('game');
    // "Noter ce jeu" on a game page links to /?game=ID&rate=1.
    let intent = params.get('rate') === '1' && /^\d+$/.test(gameId || '') ? gameId : null;
    if (params.has('rate')) { params.delete('rate'); window.history.replaceState({}, '', `?${params.toString()}`); }
    // Back from Google / Discord / the confirmation e-mail: pick up where they left off.
    if (!intent) {
      const pending = readPendingRate();
      if (pending && (!gameId || gameId === pending)) { intent = pending; gameId = pending; }
    }
    if (intent) setRateIntent(intent);
    if (gameId) {
      fetch(`/api/games?id=${gameId}`).then(r=>r.json()).then(data => {
        if (data?.id) setSelected(formatGame(data));
      }).catch(()=>{});
    }
    const userParam = params.get('user');
    if (userParam) setPublicProfile(userParam);
    if (params.get('auth') === '1') setShowAuth(true);
    const onPop = () => {
      const p = new URLSearchParams(window.location.search);
      const t = p.get('tab'); if (t) setTab(t);
      if (!p.get('game')) setSelected(null);
      setPublicProfile(p.get('user') || null);
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const tabMounted = useRef(false);
  useEffect(() => {
    if (!tabMounted.current) { tabMounted.current = true; return; }
    if (typeof window === 'undefined') return;
    window.scrollTo({ top: 0, behavior: "instant" });
    const params = new URLSearchParams(window.location.search);
    params.set('tab', tab);
    window.history.replaceState({}, '', `?${params.toString()}`);
  }, [tab]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    if (selected) {
      const already = params.get('game') === String(selected.id);
      params.set('game', selected.id);
      if (already) window.history.replaceState({}, '', `?${params.toString()}`);
      else window.history.pushState({}, '', `?${params.toString()}`);
    } else {
      params.delete('game');
      window.history.replaceState({}, '', `?${params.toString()}`);
    }
  }, [selected]);

  /* Monthly e-mail: save a Google/Discord sign-up's choice, then ask current members once. */
  useEffect(() => {
    if (!user?.id) return;
    let cancelled = false, timer;
    (async () => {
      const pending = takeOAuthNewsletter();
      const provider = user.app_metadata?.provider;
      const isNew = user.created_at && Date.now() - new Date(user.created_at).getTime() < 60 * 60 * 1000;
      if (pending && isNew && provider && provider !== "email") {
        await supabase.from("newsletter_consent").upsert(
          { user_id: user.id, opted_in: pending.optIn, source: "oauth", consent_version: NEWSLETTER_VERSION, banner_seen_at: new Date().toISOString() },
          { onConflict: "user_id", ignoreDuplicates: true });
      }
      const { data, error } = await supabase.from("newsletter_consent").select("user_id").eq("user_id", user.id).maybeSingle();
      if (!cancelled && !error && !data) timer = setTimeout(() => { if (!cancelled) setNlBanner(true); }, 2500);
    })();
    return () => { cancelled = true; clearTimeout(timer); };
  }, [user?.id]);

  /* Invite link: a new account tells the server who invited it (once, within 2 days of sign-up). */
  useEffect(() => {
    if (!user?.id) return;
    const ref = cleanRef(user.user_metadata?.ref) || readRef();
    if (!ref) return;
    const isNew = user.created_at && Date.now() - new Date(user.created_at).getTime() < 2 * 86400e3;
    if (!isNew) { clearRef(); return; }
    supabase.rpc("referral_claim", { p_ref: ref }).then(({ error }) => { if (!error) clearRef(); }, () => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id]);

  /* "Premier avis" count on my own profile. */
  const ratedIdsKey = useMemo(() => Object.keys(userRatings).sort().join(","), [userRatings]);
  useEffect(() => {
    if (!user?.id || !ratedIdsKey) return;
    let alive = true;
    pioneerGameIds(supabase, user.id, ratedIdsKey.split(","))
      .then(ids => { if (alive && ids) setMyPioneerCount(ids.length); }).catch(() => {});
    return () => { alive = false; };
  }, [user?.id, ratedIdsKey]);

  /* Popular released games with no rating at all on the site yet. */
  useEffect(() => {
    const pool = [];
    const seen = new Set();
    for (const g of [...yearGames, ...trendingGames, ...gemGames, ...topGames]) {
      if (g?.id && !seen.has(String(g.id))) { seen.add(String(g.id)); pool.push(g); }
    }
    if (pool.length === 0) return;
    let alive = true;
    const ids = pool.slice(0, 80).map(g => String(g.id));
    supabase.from("ratings").select("game_id").in("game_id", ids).limit(1000).then(({ data, error }) => {
      if (!alive || error) return;
      const rated = new Set((data || []).map(r => String(r.game_id)));
      setAwaitingGames(pool.slice(0, 80).filter(g => !rated.has(String(g.id))).slice(0, 14));
    }, () => {});
    return () => { alive = false; };
  }, [yearGames, trendingGames, gemGames, topGames]);
  // Hide the ones I just rated, without waiting for a reload.
  const awaitingList = useMemo(() => awaitingGames.filter(g => !userRatings[g.id] && !userRatings[String(g.id)]).slice(0, 12), [awaitingGames, userRatings]);

  const answerNewsletter = useCallback(async optIn => {
    setNlBanner(false);
    if (!user?.id) return;
    await supabase.from("newsletter_consent").upsert(
      { user_id: user.id, opted_in: optIn, source: "banner", consent_version: NEWSLETTER_VERSION, banner_seen_at: new Date().toISOString() },
      { onConflict: "user_id" });
  }, [user?.id]);

  /* Auth */
  useEffect(() => {
    supabase.auth.getSession().then(({ data, error }) => { if (!error && data.session?.user) setUser(data.session.user); }).catch(() => {}).finally(() => setAuthChecked(true));
    const { data:{ subscription } } = supabase.auth.onAuthStateChange((event, s) => {
      const next = s?.user || null;
      // TOKEN_REFRESHED hands us a new object for the same user: keep the old one so the
      // effects keyed on [user] (ratings, feed, realtime channel…) don't all reload.
      setUser(prev => (event !== "USER_UPDATED" && prev?.id && prev.id === next?.id) ? prev : next);
      if (event === "PASSWORD_RECOVERY") setShowResetPw(true);
    });
    return () => subscription.unsubscribe();
  }, []);

  /* Rate intent: signed in, go straight to the rating card; signed out, ask them to sign up first. */
  useEffect(() => {
    if (!rateIntent || !authChecked) return;
    if (user) {
      clearPendingRate();
      setShowAuth(false);
      setAuthMode("login");
      setScrollToReview(true);
      setRateIntent(null);
    } else if (!showAuth) {
      savePendingRate(rateIntent);
      setAuthMode("signup");
      setShowAuth(true);
    }
    // showAuth is read, not watched: closing the window must not reopen it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rateIntent, authChecked, user]);

  /* Load username from profiles */
  useEffect(() => {
    if (!user) { setProfileUsername(""); setProfileAvatar(""); return; }
    const fromMeta = user.user_metadata?.username;
    supabase.from("profiles").select("username,avatar_url").eq("id", user.id).maybeSingle()
      .then(({ data }) => {
        if (data?.username) setProfileUsername(data.username);
        else if (fromMeta) setProfileUsername(fromMeta);
        if (data?.avatar_url) setProfileAvatar(data.avatar_url);
      })
      .catch(e => console.error('loadProfile:', e));
  }, [user]);

  /* Load ratings & status */
  useEffect(() => {
    if (!user) { setUserRatings({}); setUserStatus({}); setWishlistGames([]); setPlayingGames([]); setRatedGamesList([]); setRatingsLoaded(false); return; }
    supabase.from("ratings").select("*").eq("user_id", user.id).then(({ data }) => {
      if (data) {
        const r = {};
        const games = [];
        data.forEach(d => {
          r[d.game_id] = { rating:d.rating, comment:d.comment, updatedAt:d.updated_at };
          if (d.game_title) games.push({ id:d.game_id, title:d.game_title, cover:d.game_cover||null, platform:null, year:"—", genre:null, rating:null, reviews:0, tags:[], summary:"", videoId:null });
        });
        setUserRatings(r);
        if (games.length > 0) setRatedGamesList(games);
        setRatingsLoaded(true);
      }
    }).catch(e => console.error('loadRatings:', e));
    supabase.from("game_status").select("*").eq("user_id", user.id).then(({ data }) => {
      if (data) {
        const s={};
        data.forEach(d => s[d.game_id]=d.status);
        setUserStatus(s);
        const mapGame = d => ({ id:d.game_id, title:d.game_title, cover:d.game_cover, platform:d.game_platform, year:d.game_year, genre:null, rating:null, reviews:0, tags:[], summary:"" });
        setWishlistGames(data.filter(d => d.status==="wishlist").map(mapGame));
        setPlayingGames(data.filter(d => d.status==="playing").map(mapGame));
        const hasPlaying = data.some(d => d.status === "playing");
        if (!hasPlaying && data.length > 0) setTimeout(() => setShowPlayingPrompt(true), 3000);
      }
    }).catch(e => console.error('loadStatus:', e));
  }, [user]);

  /* Home extra sections: trending, upcoming, gems, top + community stats */
  useEffect(() => {
    // Server-rendered sections are used as-is; refetch only if missing or older than 30 min
    const age = Date.now() / 1000 - (initialSections?.generatedAt || 0);
    if (!initialSections?.yearBest?.length || age > 1800) {
      fetch('/api/games/home').then(r => r.ok ? r.json() : Promise.reject(r.status)).then(data => {
        if (data.yearBest?.length) setYearGames(fmtList(data.yearBest, true));
        if (data.trending?.length) setTrendingGames(fmtList(data.trending));
        if (data.upcoming?.length) setUpcomingGames(fmtList(data.upcoming));
        if (data.gems?.length)     setGemGames(fmtList(data.gems));
        if (data.top?.length)      setTopGames(fmtList(data.top, true));
      }).catch(() => {}).finally(() => setLoadingTop(false));
    }
    supabase.rpc('get_community_stats')
      .then(({ data }) => {
        if (data) setCommunityStats({ ratings: data.ratings ?? 0, tracked: data.tracked ?? 0 });
        else setCommunityStats({ ratings: 0, tracked: 0 });
      })
      .catch(() => setCommunityStats({ ratings: 0, tracked: 0 }));
  }, []);

  /* Activity feed + popular on platform */
  useEffect(() => {
    const loadFeed = async () => {
      let feed = [];
      if (user) {
        // Load followed users' activity
        const { data: follows } = await supabase.from("follows").select("following_id").eq("follower_id", user.id);
        if (follows?.length > 0) {
          const ids = follows.map(f => f.following_id);
          const { data } = await supabase.from("ratings")
            .select("user_id, game_id, rating, comment, user_display, game_title, game_cover, updated_at")
            .in("user_id", ids).order("updated_at", { ascending: false }).limit(30);
          if (data?.length) feed = data;
        }
      }
      // Fallback to global community feed
      if (feed.length === 0) {
        const { data } = await supabase.from("ratings")
          .select("user_id, game_id, rating, comment, user_display, game_title, game_cover, updated_at")
          .order("updated_at", { ascending: false }).limit(20);
        if (data) feed = data;
      }
      setActivityFeed(feed.filter(d => d.game_title));
    };
    loadFeed().catch(() => {});
    void supabase.from("ratings")
      .select("game_id, game_title, game_cover, rating")
      .not("game_title", "is", null)
      .order("updated_at", { ascending: false })
      .limit(300)
      .then(({ data }) => {
        if (!data) return;
        const map = {};
        data.forEach(d => {
          if (!map[d.game_id]) map[d.game_id] = { id: d.game_id, title: d.game_title, cover: d.game_cover, ratings: [], count: 0 };
          map[d.game_id].ratings.push(d.rating);
          map[d.game_id].count++;
        });
        const popular = Object.values(map)
          .filter(g => g.count >= 1 && g.cover)
          .sort((a, b) => b.count - a.count)
          .slice(0, 15)
          .map(g => ({ ...g, avgRating: Math.round(g.ratings.reduce((a,r)=>a+r,0)/g.ratings.length), platform:null, year:"—", genre:null, tags:[], summary:"", videoId:null }));
        setPopularGames(popular);
      }).catch(() => {});
  }, [user]);

  /* Notifications */
  useEffect(() => {
    if (!user) { setNotifications([]); return; }
    supabase.from('notifications').select('*').eq('user_id', user.id)
      .order('created_at', { ascending: false }).limit(20)
      .then(({ data }) => { if (data) setNotifications(data); })
      .catch(e => console.error('loadNotifications:', e));
    const channel = supabase.channel('notifs').on('postgres_changes',
      { event: 'INSERT', schema: 'public', table: 'notifications', filter: `user_id=eq.${user.id}` },
      payload => setNotifications(p => [payload.new, ...p])
    ).subscribe();
    return () => supabase.removeChannel(channel);
  }, [user]);

  /* Close notif dropdown on outside click */
  useEffect(() => {
    const handler = e => { if (notifRef.current && !notifRef.current.contains(e.target)) setShowNotifs(false); };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  const markNotifsRead = async () => {
    if (!user) return;
    setNotifications(p => p.map(n => ({ ...n, read: true })));
    await supabase.from('notifications').update({ read: true }).eq('user_id', user.id).eq('read', false);
  };

  /* Top reviews */
  useEffect(() => {
    supabase.rpc('get_top_reviews').then(({ data }) => { if (data) setTopReviews(data); }).catch(() => {});
  }, []);
  useEffect(() => {
    if (!user || topReviews.length === 0) return;
    const pairs = topReviews.map(rv => `${rv.reviewer_id}_${rv.game_id}`);
    supabase.from("likes").select("reviewer_id,game_id").eq("user_id", user.id)
      .then(({ data }) => {
        if (data) setTopReviewMyLikes(new Set(data.map(l => `${l.reviewer_id}_${l.game_id}`)));
      }).catch(() => {});
  }, [user, topReviews.length]);

  /* Gaming news */
  useEffect(() => {
    if (initialNews.length > 0) return;
    fetch("/api/gaming-news")
      .then(r => r.json())
      .then(d => { if (d.items) setNewsItems(d.items); })
      .catch(() => {})
      .finally(() => setNewsLoading(false));
  }, []);
  const newsIdxRef = useRef(0);
  const slideNews = useCallback((nextIdx) => {
    setNewsVisible(false);
    setTimeout(() => { newsIdxRef.current = nextIdx; setNewsIdx(nextIdx); setNewsVisible(true); }, 320);
  }, []);

  useEffect(() => {
    if (newsItems.length === 0) return;
    const id = setInterval(() => {
      if (!newsPausedRef.current) {
        const cur = newsIdxRef.current;
        const next = cur + 3 >= newsItems.length ? 0 : cur + 3;
        slideNews(next);
      }
    }, 7000);
    return () => clearInterval(id);
  }, [newsItems.length]);

  /* Profile recommendations — fetch genres from IGDB for top-rated games */
  useEffect(() => {
    if (ratedGamesList.length === 0) { setProfileRecs([]); return; }
    const GENRE_TO_TAG = {
      "role-playing":["RPG"], "rpg":["RPG"],
      "action":["Action"], "shooter":["FPS","Action"],
      "adventure":["Aventure"], "platform":["Platformer"],
      "puzzle":["Puzzle"], "simulation":["Simulation"],
      "sport":["Sport"], "sports":["Sport"],
      "horror":["Horreur"], "indie":["Indie"],
      "open world":["Open World"], "strategy":["RPG"],
    };
    // Top 4 rated IGDB games (not RAWG) with rating >= 7
    const topIds = ratedGamesList
      .filter(g => (userRatings[g.id]?.rating || 0) >= 7 && !String(g.id).startsWith("rawg_"))
      .sort((a,b) => (userRatings[b.id]?.rating||0) - (userRatings[a.id]?.rating||0))
      .slice(0, 4)
      .map(g => g.id);
    if (topIds.length === 0) { setProfileRecs([]); return; }
    const ratedIds = new Set(ratedGamesList.map(g => String(g.id)));
    // Fetch genres for those games in parallel
    const numericIds = topIds.filter(id => /^\d+$/.test(String(id)));
    if (numericIds.length === 0) { setProfileRecs([]); return; }
    fetch(`/api/games/meta?ids=${numericIds.join(",")}`).then(r => r.json())
      .then(results => {
        const tagCount = {};
        (Array.isArray(results) ? results : []).forEach(data => {
          if (!Array.isArray(data?.genres)) return;
          data.genres.forEach(name => {
            const key = (name || "").toLowerCase();
            const matched = Object.entries(GENRE_TO_TAG).find(([k]) => key.includes(k));
            if (matched) matched[1].forEach(t => { tagCount[t] = (tagCount[t] || 0) + 1; });
          });
        });
        const tags = Object.entries(tagCount).sort((a,b) => b[1]-a[1]).slice(0,4).map(([t]) => t);
        if (tags.length === 0) return;
        return fetch(`/api/games/discover?tags=${encodeURIComponent(tags.join(','))}`).then(r => r.json());
      })
      .then(data => {
        if (!Array.isArray(data)) return;
        const recs = data
          .map(g => formatGame(g))
          .filter(g => g.cover && !ratedIds.has(String(g.id)))
          .slice(0, 10);
        setProfileRecs(recs);
      }).catch(() => {});
  }, [ratedGamesList.length]);

  /* User lists */
  useEffect(() => {
    if (!user) { setUserLists([]); return; }
    supabase.from("user_lists").select("id, name, created_at").eq("user_id", user.id).order("created_at", { ascending: false })
      .then(({ data }) => { if (data) setUserLists(data); }).catch(() => {});
  }, [user]);

  const createList = async () => {
    if (!newListName.trim() || !user) return;
    const { data } = await supabase.from("user_lists").insert({ user_id: user.id, name: newListName.trim() }).select().single();
    if (data) { setUserLists(p => [data, ...p]); setNewListName(""); setShowCreateList(false); }
  };

  /* Search suggestions */
  useEffect(() => {
    if (searchQ.length < 2) { setSuggestions([]); setShowSuggestions(false); return; }
    setSuggLoading(true);
    const ctrl = new AbortController();
    const timer = setTimeout(() => {
      fetch(`/api/games?q=${encodeURIComponent(searchQ)}&offset=0`, { signal: ctrl.signal })
        .then(r => r.json())
        .then(data => {
          const items = (Array.isArray(data) ? data : [])
            .slice(0, 8)
            .map(g => ({ id: g.id, title: g.name, cover: formatCover(g.cover?.url), year: formatYear(g.first_release_date), genre: g.genres?.[0]?.name || "" }));
          setSuggestions(items);
          setShowSuggestions(items.length > 0);
          setSuggLoading(false);
        }).catch(e => { if (e.name !== 'AbortError') setSuggLoading(false); });
    }, 220);
    return () => { clearTimeout(timer); ctrl.abort(); };
  }, [searchQ]);

  /* Close suggestions on outside click */
  useEffect(() => {
    const handler = e => { if (suggRef.current && !suggRef.current.contains(e.target)) setShowSuggestions(false); };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  /* Explore */
  const exploreSeq = useRef(0);
  const fetchExplore = useCallback(async (q, plat, offset = 0) => {
    const seq = ++exploreSeq.current;
    if (offset === 0) { setLoadingEx(true); setExploreGames([]); setHasMoreEx(true); }
    else setLoadingMoreEx(true);
    try {
      const platId = plat && plat !== "Tous" ? PLATFORM_IDS[plat] : null;
      const platParam = platId ? `&platform=${platId}` : "";
      const url = q.length >= 2
        ? `/api/games?q=${encodeURIComponent(q)}&offset=${offset}${platParam}`
        : `/api/games?offset=${offset}${platParam}`;
      const data = await fetch(url).then(r=>r.json());
      if (seq !== exploreSeq.current) return; // a newer search started meanwhile
      const games = (Array.isArray(data) ? data : []).map(formatGame).filter(g=>g.cover);
      if (offset === 0) setExploreGames(games);
      else setExploreGames(prev => { const ids = new Set(prev.map(g=>String(g.id))); return [...prev, ...games.filter(g=>!ids.has(String(g.id)))]; });
      setHasMoreEx((Array.isArray(data) ? data.length : 0) >= 20);
    } catch(e) { if (seq === exploreSeq.current) { console.error('fetchExplore:', e); setHasMoreEx(false); } }
    if (seq !== exploreSeq.current) return;
    setLoadingEx(false);
    setLoadingMoreEx(false);
  }, []);

  // Keep refs in sync with state so observers don't need them as deps
  useEffect(() => { hasMoreExRef.current = hasMoreEx; }, [hasMoreEx]);
  useEffect(() => { loadingExRef.current = loadingEx; }, [loadingEx]);
  useEffect(() => { loadingMoreExRef.current = loadingMoreEx; }, [loadingMoreEx]);
  useEffect(() => { exploreOffsetRef.current = exploreOffset; }, [exploreOffset]);
  useEffect(() => { searchQRef.current = searchQ; }, [searchQ]);
  useEffect(() => { platFilterRef.current = platFilter; }, [platFilter]);

  const lastExploreKey = useRef(null);
  useEffect(() => {
    if (tab!=="explore") return;
    const q = searchQ.length >= 2 ? searchQ : "";
    const key = `${q}|${platFilter}`;
    if (key === lastExploreKey.current) return; // same query as last time: keep results + scroll
    const timer = setTimeout(() => {
      lastExploreKey.current = key;
      setExploreOffset(0);
      exploreOffsetRef.current = 0; // reset immediately so IntersectionObserver sees it
      fetchExplore(q, platFilter, 0);
    }, q ? 350 : 0);
    return ()=>clearTimeout(timer);
  }, [searchQ, platFilter, tab, fetchExplore]);

  /* Infinite scroll sentinel — re-attaches when tab or initial load changes so
     IntersectionObserver fires again if sentinel was already in view after load */
  useEffect(() => {
    if (tab !== "explore" || !sentinelRef.current) return;
    const obs = new IntersectionObserver(entries => {
      if (entries[0].isIntersecting && hasMoreExRef.current && !loadingExRef.current && !loadingMoreExRef.current) {
        loadingMoreExRef.current = true; // prevent double-fire before state update
        const nextOffset = exploreOffsetRef.current + 20;
        exploreOffsetRef.current = nextOffset;
        setExploreOffset(nextOffset);
        fetchExplore(searchQRef.current, platFilterRef.current, nextOffset);
      }
    }, { threshold: 0.1 });
    obs.observe(sentinelRef.current);
    return () => obs.disconnect();
  }, [tab, loadingEx]); // eslint-disable-line react-hooks/exhaustive-deps

  /* Discover */
  const discoSeq = useRef(0);
  const fetchDisco = useCallback(async (tags, offset = 0) => {
    const seq = ++discoSeq.current;
    if (tags.length === 0) { setDiscoGames([]); setLoadingDisco(false); return; }
    if (offset === 0) { setLoadingDisco(true); setDiscoGames([]); setHasMoreDisco(true); }
    else setLoadingMoreDisco(true);
    try {
      const data = await fetch(`/api/games/discover?tags=${encodeURIComponent(tags.join(','))}&offset=${offset}`).then(r=>r.json());
      if (seq !== discoSeq.current) return;
      const games = (Array.isArray(data) ? data : []).map(formatGame).filter(g => g.cover);
      if (offset === 0) setDiscoGames(games);
      else setDiscoGames(prev => { const ids = new Set(prev.map(g=>g.id)); return [...prev, ...games.filter(g=>!ids.has(g.id))]; });
      setHasMoreDisco((Array.isArray(data) ? data.length : 0) >= 20);
    } catch(e) { if (seq === discoSeq.current) { console.error('fetchDisco:', e); setHasMoreDisco(false); } }
    if (seq !== discoSeq.current) return;
    setLoadingDisco(false); setLoadingMoreDisco(false);
  }, []);

  // Keep discover refs in sync
  useEffect(() => { hasMoreDiscoRef.current = hasMoreDisco; }, [hasMoreDisco]);
  useEffect(() => { loadingDiscoRef.current = loadingDisco; }, [loadingDisco]);
  useEffect(() => { loadingMoreDiscoRef.current = loadingMoreDisco; }, [loadingMoreDisco]);
  useEffect(() => { discoOffsetRef.current = discoOffset; }, [discoOffset]);
  useEffect(() => { activeTagsRef.current = activeTags; }, [activeTags]);

  useEffect(() => { setDiscoOffset(0); fetchDisco(activeTags, 0); }, [activeTags]);

  /* Discover infinite scroll sentinel — re-attaches when tab or initial load changes */
  useEffect(() => {
    if (tab !== "discover" || !discoSentinelRef.current) return;
    const obs = new IntersectionObserver(entries => {
      if (entries[0].isIntersecting && hasMoreDiscoRef.current && !loadingDiscoRef.current && !loadingMoreDiscoRef.current && activeTagsRef.current.length > 0) {
        loadingMoreDiscoRef.current = true; // prevent double-fire before state update
        const next = discoOffsetRef.current + 20;
        discoOffsetRef.current = next;
        setDiscoOffset(next);
        fetchDisco(activeTagsRef.current, next);
      }
    }, { threshold: 0.1 });
    obs.observe(discoSentinelRef.current);
    return () => obs.disconnect();
  }, [tab, loadingDisco]); // eslint-disable-line react-hooks/exhaustive-deps

  const logout = async () => { await supabase.auth.signOut(); setUser(null); setUserRatings({}); setUserStatus({}); setWishlistGames([]); };

  const allRatedGames = useMemo(() => {
    const seen = new Set();
    return [...ratedGamesList, ...topGames, ...exploreGames, ...discoGames].filter(g => {
      const k = String(g.id);
      if (!userRatings[g.id] || seen.has(k)) return false;
      seen.add(k); return true;
    });
  }, [ratedGamesList, topGames, exploreGames, discoGames, userRatings]);

  /* Keep the collection in sync when a game is rated from its page */
  useEffect(() => {
    if (!selected || !userRatings[selected.id]) return;
    setRatedGamesList(prev => prev.some(g => String(g.id) === String(selected.id)) ? prev : [selected, ...prev]);
  }, [selected, userRatings]);

  /* Cmd/Ctrl+K (or "/") → command palette */
  const searchInputRef = useRef(null);
  const [paletteOpen, setPaletteOpen] = useState(false);
  useEffect(() => {
    const onKey = e => {
      const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(e.target?.tagName) || e.target?.isContentEditable;
      if (((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") || (e.key === "/" && !typing)) {
        e.preventDefault();
        setPaletteOpen(o => !o);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const paletteActions = useMemo(() => {
    const go = tb => () => { setSelected(null); setPublicProfile(null); setTab(tb); };
    const nav = href => () => { window.location.href = href; };
    const y = new Date().getMonth() === 0 ? new Date().getFullYear() - 1 : new Date().getFullYear();
    const icon = d => <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">{d}</svg>;
    return [
      { id: "home", label: "Accueil", icon: icon(<><path d="M3 11l9-8 9 8"/><path d="M5 10v10h14V10"/></>), run: go("home") },
      { id: "explore", label: "Explorer les jeux", icon: icon(<><circle cx="11" cy="11" r="7"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></>), run: go("explore") },
      { id: "discover", label: "Découvrir par envie", icon: icon(<polygon points="3 11 22 2 13 21 11 13 3 11"/>), run: go("discover") },
      { id: "profile", label: "Mon profil", icon: icon(<><circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 4-6 8-6s8 2 8 6"/></>), run: user ? go("profile") : () => setShowAuth(true) },
      { id: "recap", label: `Mon année ${y}`, icon: icon(<><rect x="3" y="4" width="18" height="17" rx="2"/><line x1="3" y1="9" x2="21" y2="9"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="16" y1="2" x2="16" y2="6"/></>), run: nav("/recap") },
      { id: "rank", label: `Meilleurs jeux de ${new Date().getFullYear()}`, icon: icon(<><path d="M8 21h8"/><path d="M12 17v4"/><path d="M7 4h10v5a5 5 0 0 1-10 0z"/></>), run: nav(`/meilleurs-jeux/${new Date().getFullYear()}`) },
      { id: "releases", label: "Calendrier des sorties", icon: icon(<><rect x="3" y="4" width="18" height="17" rx="2"/><line x1="3" y1="9" x2="21" y2="9"/></>), run: nav("/classements") },
    ];
  }, [user]);

  const profileStats = useMemo(() => {
    const ratingVals = Object.values(userRatings);
    const avg = ratingVals.length > 0
      ? (ratingVals.reduce((a, b) => a + b.rating, 0) / ratingVals.length).toFixed(1)
      : "—";
    return [
      { key:"rated",   v: Object.keys(userRatings).length, l: t("gamesRated") },
      { key:"list",    v: Object.keys(userStatus).length,  l: t("inMyList") },
      { key:"wish",    v: wishlistGames.length,            l: t("wantToPlay") },
      { key:"playing", v: playingGames.length,             l: t("s_playing") },
      { key:"avg",     v: avg,                             l: t("avgRating") },
    ];
  }, [userRatings, userStatus, wishlistGames.length, playingGames.length, t]);

  const profileFavs = useMemo(() =>
    ratedGamesList
      .filter(g => (userRatings[g.id]?.rating || 0) >= 8)
      .sort((a,b) => (userRatings[b.id]?.rating||0) - (userRatings[a.id]?.rating||0)),
    [ratedGamesList, userRatings]);

  const ratingDistribution = useMemo(() => {
    const counts = {};
    for (let n = 1; n <= 10; n++) counts[n] = 0;
    Object.values(userRatings).forEach(r => { if (r.rating >= 1 && r.rating <= 10) counts[r.rating]++; });
    const maxC = Math.max(1, ...Object.values(counts));
    return { counts, maxC };
  }, [userRatings]);

  const streak = useMemo(() => {
    const DAY = 86400000;
    const today = new Date(); today.setHours(0,0,0,0);
    const todayTs = today.getTime();
    const days = [...new Set(
      Object.values(userRatings)
        .filter(r => r.updatedAt)
        .map(r => { const d = new Date(r.updatedAt); d.setHours(0,0,0,0); return d.getTime(); })
    )].sort((a,b) => b - a);
    if (days.length === 0 || days[0] < todayTs - DAY) return 0;
    let count = 1;
    for (let i = 1; i < days.length; i++) {
      if (days[i-1] - days[i] === DAY) count++;
      else break;
    }
    return count;
  }, [userRatings]);

  /* ── First-run onboarding: a new account with no rating gets the swipe flow once ── */
  const onboardingPool = useMemo(() => {
    const seen = new Set(); const out = [];
    const lists = [topGames, yearGames, trendingGames];
    for (let k = 0; k < 30 && out.length < 30; k++) {
      for (const l of lists) {
        const g = l[k];
        if (g?.cover && !seen.has(g.id)) { seen.add(g.id); out.push(g); }
      }
    }
    return out;
  }, [topGames, yearGames, trendingGames]);

  useEffect(() => {
    if (!user || !ratingsLoaded || Object.keys(userRatings).length > 0 || onboardingPool.length < 10) return;
    try { if (localStorage.getItem(`jl_onb_${user.id}`)) return; } catch { return; }
    const id = setTimeout(() => setShowOnboarding(true), 900);
    return () => clearTimeout(id);
  }, [user, ratingsLoaded, userRatings, onboardingPool.length]);

  const closeOnboarding = useCallback(() => {
    setShowOnboarding(false);
    try { if (user) localStorage.setItem(`jl_onb_${user.id}`, "1"); } catch { /* private mode */ }
  }, [user]);

  const quickRate = useCallback(async (game, rating) => {
    setUserRatings(p => ({ ...p, [game.id]: { rating, comment: "" } }));
    setRatedGamesList(prev => prev.some(g => String(g.id) === String(game.id)) ? prev : [game, ...prev]);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session?.access_token) return;
      const res = await fetch("/api/ratings", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${session.access_token}` },
        body: JSON.stringify({ gameId: String(game.id), rating, comment: "", gameTitle: game.title, gameCover: game.cover, userDisplay: profileUsername || user?.email?.split("@")[0] || "" }),
      });
      if (!res.ok) throw new Error(String(res.status));
    } catch (e) {
      console.error("quickRate:", e);
      setUserRatings(p => { const c = { ...p }; delete c[game.id]; return c; });
    }
  }, [profileUsername, user]);

  /* ── "Préviens-moi": an upcoming game in "Envie de jouer" gets a mail on release day ── */
  const toggleWatch = useCallback(async game => {
    if (!user) { setShowAuth(true); return; }
    const on = userStatus[game.id] === "wishlist";
    const prev = userStatus[game.id] || null;
    setUserStatus(p => ({ ...p, [game.id]: on ? null : "wishlist" }));
    setWishlistGames(p => on ? p.filter(g => String(g.id) !== String(game.id)) : [game, ...p.filter(g => String(g.id) !== String(game.id))]);
    const { error } = on
      ? await supabase.from("game_status").delete().eq("user_id", user.id).eq("game_id", game.id)
      : await supabase.from("game_status").upsert({
          user_id: user.id, game_id: game.id, status: "wishlist",
          game_title: game.title, game_cover: game.cover, game_platform: game.platform, game_year: String(game.year),
        }, { onConflict: "user_id,game_id" });
    if (error) {
      console.error("toggleWatch:", error);
      setUserStatus(p => ({ ...p, [game.id]: prev }));
    }
  }, [user, userStatus]);

  const recapYear = (() => { const d = new Date(); return d.getMonth() === 0 ? d.getFullYear() - 1 : d.getFullYear(); })();
  const showRecapBanner = (() => { const m = new Date().getMonth(); return m === 11 || m === 0; })();

  const weeklyChallenge = useMemo(() => {
    const pool = gemGames.length ? gemGames : yearGames.length ? yearGames : topGames;
    if (pool.length === 0) return null;
    const now = new Date();
    const weekNum = Math.floor((now - new Date(now.getFullYear(), 0, 1)) / (7 * 86400000));
    return pool[weekNum % pool.length] || pool[0];
  }, [gemGames, yearGames, topGames]);

  return (
    <div data-theme="dark" suppressHydrationWarning style={{ minHeight:"100vh", background:th.bg, color:th.text, fontFamily:"var(--f-body)" }}>
      <style>{CSS}</style>


      {/* ── NAV ── */}
      <nav className="top-nav" style={{ position:"sticky", top:0, zIndex:100, height:64, display:"flex", alignItems:"center", justifyContent:"space-between", padding:"0 28px", background:th.bgNav, backdropFilter:"blur(10px)", WebkitBackdropFilter:"blur(10px)", borderBottom:`1px solid ${th.borderS}` }}>
        {/* Logo */}
        <Link href="/" onClick={ev=>{ if(!isPlainClick(ev)) return; ev.preventDefault(); setSelected(null); setTab("home"); }} style={{ display:"flex", alignItems:"center", gap:10, cursor:"pointer", textDecoration:"none" }}>
          <div style={{ width:32, height:32, borderRadius:8, background:"#ff6b35", display:"flex", alignItems:"center", justifyContent:"center", flexShrink:0 }}>
            <svg width="18" height="18" viewBox="0 0 32 32" fill="none" aria-hidden="true">
              <ellipse cx="16" cy="24.5" rx="8.5" ry="3" fill="rgba(255,255,255,.9)"/>
              <rect x="14.2" y="12" width="3.6" height="12.5" rx="1.8" fill="white"/>
              <circle cx="16" cy="10" r="4.8" fill="white"/>
              <circle cx="9.5" cy="24.8" r="1.6" fill="#b83a00"/>
              <circle cx="22.5" cy="24.8" r="1.6" fill="#b83a00"/>
            </svg>
          </div>
          <span style={{ fontFamily:"var(--f-display)", fontWeight:800, fontSize:19, letterSpacing:"-.3px", color:"#fff" }}>
            Joystick<span style={{ color:"#ff6b35" }}>Log</span>
          </span>
        </Link>

        {/* Center nav */}
        <div className="nav-center" style={{ gap:2, alignSelf:"stretch", alignItems:"stretch" }}>
          {[["home",t("home")],["explore",t("explore")],["discover",t("discover")],["profile",t("profile")]].map(([id,label]) => (
            <button key={id} className={`nav-btn ${tab===id?"active":""}`} onClick={()=>setTab(id)}>{label}</button>
          ))}
        </div>

        {/* Right side */}
        <div style={{ display:"flex", alignItems:"center", gap:10 }}>
          <button className="nav-search" onClick={()=>setPaletteOpen(true)} aria-label="Rechercher un jeu (Ctrl+K)">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
            <span className="hide-m">Rechercher</span>
            <kbd className="hide-m">Ctrl K</kbd>
          </button>
          {user ? (
            <>
              {/* Notifications */}
              <div ref={notifRef} style={{ position:"relative" }}>
                <button onClick={()=>{ setShowNotifs(v=>!v); if(!showNotifs) markNotifsRead(); }} className="nav-icon" aria-label="Notifications" style={{ position:"relative" }}>
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg>
                  {notifications.filter(n=>!n.read).length > 0 && (
                    <span style={{ position:"absolute", top:6, right:6, width:8, height:8, borderRadius:"50%", background:"#ff6b35", border:"2px solid #0c0b10" }} />
                  )}
                </button>
                {showNotifs && (
                  <div style={{ position:"absolute", top:"calc(100% + 8px)", right:0, width:300, background:th.bgModal, border:`1px solid ${th.border}`, borderRadius:16, zIndex:300, boxShadow:"0 24px 60px rgba(0,0,0,.55)", overflow:"hidden" }}>
                    <div style={{ padding:"14px 16px 10px", borderBottom:`1px solid ${th.borderS}`, fontFamily:"var(--f-display)", fontWeight:800, fontSize:14, color:th.textHigh }}>Notifications</div>
                    {notifications.length === 0 ? (
                      <div style={{ padding:"24px 16px", textAlign:"center", color:th.textLow, fontFamily:"var(--f-ui)", fontSize:13 }}>Aucune notification</div>
                    ) : (
                      <div style={{ maxHeight:340, overflowY:"auto" }}>
                        {notifications.map(n => (
                          <div key={n.id} onClick={()=>{ if(n.game_id) setSelected({ id:n.game_id, title:n.game_title||"", cover:n.game_cover||null, platform:null, year:"—", genre:null, rating:null, reviews:0, tags:[], summary:"", allPlatforms:[], videoId:null }); setShowNotifs(false); }}
                            style={{ display:"flex", gap:10, alignItems:"center", padding:"11px 16px", cursor:n.game_id?"pointer":"default", background:n.read?"transparent":"rgba(255,107,53,.04)", borderBottom:"1px solid rgba(255,255,255,.04)", transition:"background .15s" }}
                            onMouseEnter={e=>{if(n.game_id)e.currentTarget.style.background="rgba(255,107,53,.07)";}}
                            onMouseLeave={e=>{e.currentTarget.style.background=n.read?"transparent":"rgba(255,107,53,.04)";}}>
                            {n.game_cover
                              ? <img src={n.game_cover} alt="" style={{ width:30, height:40, borderRadius:5, objectFit:"cover", flexShrink:0 }} />
                              : <div style={{ width:30, height:40, borderRadius:5, background:"rgba(255,255,255,.06)", flexShrink:0, display:"flex", alignItems:"center", justifyContent:"center", fontSize:14 }}>{n.type==="follow"?"👤":n.type==="reply"?"💬":"❤️"}</div>}
                            <div style={{ flex:1, minWidth:0 }}>
                              <div style={{ fontSize:12, color:th.textMid, fontFamily:"var(--f-ui)", fontWeight:600, lineHeight:1.4 }}>
                                <span style={{ color:"var(--accent-2)" }}>{n.from_user || "Quelqu'un"}</span>
                                {n.type==="reply" ? " a répondu à ta critique" : n.type==="follow" ? " te suit maintenant" : " a liké ta critique"}
                              </div>
                              {n.game_title && <div style={{ fontSize:11, color:th.textLow, fontFamily:"var(--f-body)", marginTop:2, overflow:"hidden", textOverflow:"ellipsis", whiteSpace:"nowrap" }}>{n.game_title}</div>}
                              <div style={{ fontSize:10, color:th.textFaint, fontFamily:"var(--f-body)", marginTop:2 }}>{timeAgo(n.created_at)}</div>
                            </div>
                            {!n.read && <div style={{ width:6, height:6, borderRadius:"50%", background:"#ff6b35", flexShrink:0 }} />}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>

              <button onClick={()=>setTab("profile")} title={t("profile")} aria-label={t("profile")}
                style={{ width:34, height:34, borderRadius:8, background:"#ff6b35", border:"none", padding:0, display:"flex", alignItems:"center", justifyContent:"center", overflow:"hidden", cursor:"pointer", outline: tab==="profile" ? "2px solid rgba(255,255,255,.6)" : "none", outlineOffset:2 }}>
                {profileAvatar
                  ? <img src={profileAvatar} alt="" style={{ width:"100%", height:"100%", objectFit:"cover" }} />
                  : <span style={{ fontFamily:"var(--f-display)", fontWeight:800, fontSize:15, color:"#160800" }}>{(profileUsername || user.email || "?").charAt(0).toUpperCase()}</span>
                }
              </button>
              <button onClick={()=>setShowSettings(true)} className="hide-m nav-icon" title={t("settings_title")} aria-label={t("settings_title")}>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>
              </button>
              <button onClick={logout} className="hide-m nav-icon" title={t("logout")} aria-label={t("logout")}>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg>
              </button>
            </>
          ) : (
            <button className="btn btn-light" onClick={()=>setShowAuth(true)} style={{ padding:"8px 20px", fontSize:13 }}>{t("loginBtn")}</button>
          )}
        </div>
      </nav>

      {/* ══ HOME HERO ══ */}
      {tab==="home" && (
        <HeroSpotlight games={yearGames.length ? yearGames : topGames} t={t} user={user} bg={th.bg}
          onOpen={setSelected} onStart={()=>{ setAuthMode("signup"); setShowAuth(true); }} onExplore={()=>setTab("explore")}
          stats={[
            communityStats?.ratings > 0 && { n: communityStats.ratings.toLocaleString(lang), l: t("communityRatings") },
            communityStats?.tracked > 0 && { n: communityStats.tracked.toLocaleString(lang), l: t("communityTracked") },
            user && Object.keys(userRatings).length > 0 && { n: Object.keys(userRatings).length, l: t("myRatings") },
          ].filter(Boolean)} />
      )}

      <div className="main-container" style={{ maxWidth:1180, margin:"0 auto", padding:"0 22px 80px", position:"relative", zIndex:1 }}>

        {/* ══ HOME GRID ══ */}
        {tab==="home" && (
          <div style={{ paddingTop: showRecapBanner ? 32 : 64 }}>
            {showRecapBanner && (
              <a href="/recap" className="recap-banner">
                <span className="recap-year" aria-hidden="true">{recapYear}</span>
                <span style={{ flex:1, minWidth:0 }}>
                  <span className="recap-k">Nouveau · ton récap annuel</span>
                  <span className="recap-t">{user ? `Ton année ${recapYear} en jeux est prête` : `Ton année ${recapYear} en jeux vidéo, en une minute`}</span>
                </span>
                <span className="recap-go">Voir <span aria-hidden="true">→</span></span>
              </a>
            )}

            {/* ── TOP OF THE YEAR ── */}
            <section style={{ marginTop: showRecapBanner ? 56 : 0 }}>
              <SectionHead big title={t("yearTitle")} sub={t("yearSub")}
                right={<a href={`/meilleurs-jeux/${new Date().getFullYear()}`} className="btn-ghost hide-m" style={{ fontSize:13, padding:"7px 14px", flexShrink:0 }}>Classement complet →</a>} />
              {loadingTop && yearGames.length === 0 ? (
                <div style={{ display:"flex", gap:14, overflow:"hidden" }}>{[0,1,2,3,4].map(k => <div key={k} className="skel" style={{ flex:"0 0 170px", height:250, borderRadius:8 }} />)}</div>
              ) : yearGames.length > 0 ? (
                <TopTenRow games={yearGames} onClick={setSelected} userRatings={userRatings} />
              ) : <div style={{ textAlign:"center", padding:"50px 0", color:"var(--c-text-4)", fontFamily:"var(--f-ui)" }}>{t("loadError")}</div>}
            </section>

            {/* ── TRENDING ── */}
            {trendingGames.length > 0 && <section className="home-sec">
              <SectionHead title={t("trendingTitle")} sub={t("trendingTag")} />
              <HScrollSection games={trendingGames} onClick={setSelected} />
            </section>}

            {/* ── RELEASE CALENDAR ── */}
            {upcomingGames.length > 0 && <section className="home-sec">
              <SectionHead title={t("upcomingTitle")} sub={t("calSub")}
                right={<a href={`/sorties/${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, "0")}`} className="btn-ghost hide-m" style={{ fontSize:13, padding:"7px 14px", flexShrink:0 }}>Calendrier complet →</a>} />
              <ReleaseCalendar games={upcomingGames} onClick={setSelected} t={t} lang={lang} watched={userStatus} onWatch={toggleWatch} />
            </section>}

            {/* ── WAITING FOR A FIRST REVIEW ── */}
            {awaitingList.length > 0 && <section className="home-sec">
              <SectionHead title="Ces jeux attendent leur premier avis" sub="Personne ne les a encore notés ici. Le premier à le faire gagne le badge Premier avis." />
              <HScrollSection games={awaitingList} onClick={g => { setSelected(g); setRateIntent(String(g.id)); }} />
            </section>}

            <div className="home-sec">
            {/* ── ACTUS GAMING ── */}
            <div>
              <div style={{ display:"flex", justifyContent:"space-between", alignItems:"flex-end", marginBottom:20 }}>
                <div>
                  <h2 style={{ fontFamily:"var(--f-display)", fontWeight:800, fontSize:26, color:th.textHigh, letterSpacing:-.4, lineHeight:1, margin:0 }}>Actus</h2>
                  <div style={{ fontSize:13, color:"var(--c-text-3)", fontFamily:"var(--f-ui)", marginTop:6 }}>JV.com, IGN, Gamekult…</div>
                </div>
                {!newsLoading && newsItems.length > 0 && (
                  <div style={{ display:"flex", gap:8 }}>
                    <button className="nav-icon" aria-label="Précédent" onClick={() => slideNews(Math.max(0, newsIdx - 3))} disabled={newsIdx === 0} style={{ opacity: newsIdx === 0 ? .35 : 1, cursor: newsIdx === 0 ? "default" : "pointer" }}>
                      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"><polyline points="15 18 9 12 15 6"/></svg>
                    </button>
                    <button className="nav-icon" aria-label="Suivant" onClick={() => slideNews(newsIdx + 3)} disabled={newsIdx + 3 >= newsItems.length} style={{ opacity: newsIdx + 3 >= newsItems.length ? .35 : 1, cursor: newsIdx + 3 >= newsItems.length ? "default" : "pointer" }}>
                      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"><polyline points="9 18 15 12 9 6"/></svg>
                    </button>
                  </div>
                )}
              </div>
              {newsLoading ? (
                <div className="news-grid" style={{ display:"grid", gridTemplateColumns:"repeat(3,1fr)", gap:14 }}>
                  {[0,1,2].map(k => <div key={k} className="skel" style={{ height:230, borderRadius:10 }} />)}
                </div>
              ) : newsItems.length === 0 ? (
                <div style={{ textAlign:"center", padding:"40px 0", color:"rgba(255,255,255,.18)", fontFamily:"var(--f-ui)", fontSize:13 }}>Actus indisponibles pour le moment</div>
              ) : (
                <>
                  <div className="news-grid" style={{ display:"grid", gridTemplateColumns:"repeat(3,1fr)", gap:14, opacity: newsVisible ? 1 : 0, transform: newsVisible ? "none" : "translateY(4px)", transition:"opacity .25s ease, transform .25s ease" }}
                    onMouseEnter={() => { newsPausedRef.current = true; }}
                    onMouseLeave={() => { newsPausedRef.current = false; }}>
                    {newsItems.slice(newsIdx, newsIdx + 3).map((item, i) => {
                      const d = item.date ? new Date(item.date) : null;
                      const dateStr = d && !isNaN(d) ? d.toLocaleDateString(lang, { day:"numeric", month:"short" }) : "";
                      return (
                        <a key={newsIdx + i} href={item.link} target="_blank" rel="noopener noreferrer"
                          className="card" style={{ display:"block", textDecoration:"none" }}>
                          <div style={{ width:"100%", height:140, overflow:"hidden", position:"relative", background:"rgba(255,255,255,.04)" }}>
                            {item.image && <img src={item.image} alt="" loading="lazy" decoding="async" style={{ width:"100%", height:"100%", objectFit:"cover", display:"block" }} />}
                          </div>
                          <div style={{ padding:"12px 14px 14px" }}>
                            <div style={{ display:"flex", gap:8, fontSize:11, color:"var(--c-text-3)", fontFamily:"var(--f-mono)", marginBottom:7 }}>
                              <span style={{ color:"var(--accent-2)", fontWeight:700 }}>{item.source}</span>
                              {dateStr && <span>{dateStr}</span>}
                            </div>
                            <p style={{ margin:0, fontFamily:"var(--f-ui)", fontWeight:600, fontSize:14, color:"rgba(255,255,255,.92)", lineHeight:1.35, display:"-webkit-box", WebkitLineClamp:3, WebkitBoxOrient:"vertical", overflow:"hidden" }}>{item.title}</p>
                          </div>
                        </a>
                      );
                    })}
                  </div>
                  <div style={{ display:"flex", justifyContent:"center", gap:6, marginTop:16 }}>
                    {Array.from({ length: Math.ceil(newsItems.length / 3) }).map((_, pi) => (
                      <button key={pi} onClick={() => slideNews(pi * 3)}
                        aria-label={`Page ${pi + 1}`} style={{ width: pi === Math.floor(newsIdx / 3) ? 18 : 6, height:6, borderRadius:3, border:"none", background: pi === Math.floor(newsIdx / 3) ? "#fff" : "rgba(255,255,255,.18)", padding:0, cursor:"pointer", transition:"width .2s ease, background .2s" }} />
                    ))}
                  </div>
                </>
              )}
            </div>

            
            </div>

            {/* ── CHALLENGE DE LA SEMAINE ── */}
            {weeklyChallenge && (
              <div style={{ marginTop:56 }}>
                <div className="sect-divider" style={{ marginTop:0, marginBottom:40 }} />
                <div style={{ display:"flex", gap:20, alignItems:"center", background:"var(--c-el)", border:"1px solid var(--c-border-s)", borderLeft:"3px solid var(--accent-2)", borderRadius:10, padding:"20px 24px" }}>
                  <div style={{ flexShrink:0, width:66, height:88, borderRadius:6, overflow:"hidden", background:"rgba(255,255,255,.05)" }}>
                    {weeklyChallenge.cover && <img src={weeklyChallenge.cover} alt={weeklyChallenge.title} style={{ width:"100%", height:"100%", objectFit:"cover" }} />}
                  </div>
                  <div style={{ flex:1, position:"relative", zIndex:1 }}>
                    <div style={{ fontSize:13, color:"var(--c-text-3)", fontWeight:500, fontFamily:"var(--f-ui)", letterSpacing:0, marginBottom:6 }}>Le jeu de la semaine</div>
                    <div style={{ fontFamily:"var(--f-display)", fontWeight:800, fontSize:22, color:"#fff", marginBottom:6, letterSpacing:"-.3px" }}>{weeklyChallenge.title}</div>
                    <div style={{ fontSize:14, color:"var(--c-text-2)", fontFamily:"var(--f-body)", marginBottom:14 }}>
                      {userRatings[weeklyChallenge.id] ? `Tu lui as mis ${userRatings[weeklyChallenge.id].rating}/10.` : "Tu y as joué ? Dis-nous ce que tu en penses."}
                    </div>
                    <button className="btn-ghost" onClick={() => setSelected(weeklyChallenge)} style={{ fontSize:13, padding:"7px 14px" }}>
                      {userRatings[weeklyChallenge.id] ? "Voir ma note" : "Noter ce jeu"}
                    </button>
                  </div>
                </div>
              </div>
            )}

            
            {/* ── HIDDEN GEMS ── */}
            {gemGames.length > 0 && <section className="home-sec">
              <SectionHead title={t("gemsTitle")} sub={t("gemsTag")} />
              <HScrollSection games={gemGames} onClick={setSelected} />
            </section>}

            {/* ── ALL-TIME CLASSICS ── */}
            {topGames.length > 0 && <section className="home-sec">
              <SectionHead title={t("classicsTitle")} sub={t("classicsSub")} />
              <HScrollSection games={topGames} onClick={setSelected} />
            </section>}

            {/* ── POPULAR ON JOYSTICKLOG ── */}
            {popularGames.length > 0 && (
              <div style={{ marginTop:72 }}>
                <div className="sect-divider" style={{ marginTop:0, marginBottom:40 }} />
                <div style={{ display:"flex", justifyContent:"space-between", alignItems:"flex-end", marginBottom:24 }}>
                  <div className="sect-h">
                    <div>
                      <h2 style={{ fontFamily:"var(--f-display)", fontWeight:800, fontSize:26, color:th.textHigh, letterSpacing:-.4, lineHeight:1 }}>{t("popularTitle")}</h2>
                      <div style={{ fontSize:13, color:"var(--c-text-3)", fontFamily:"var(--f-ui)", marginTop:6 }}>{t("popularTag")}</div>
                    </div>
                  </div>
                </div>
                <HScrollSection games={popularGames} onClick={g=>setSelected(g)} />
              </div>
            )}

            {/* ── ACTIVITY FEED ── */}
            {activityFeed.length > 0 && (
              <div style={{ marginTop:72 }}>
                <div className="sect-divider" style={{ marginTop:0, marginBottom:40 }} />
                <div style={{ display:"flex", justifyContent:"space-between", alignItems:"flex-end", marginBottom:28 }}>
                  <div className="sect-h">
                    <div>
                      <h2 style={{ fontFamily:"var(--f-display)", fontWeight:800, fontSize:26, color:th.textHigh, letterSpacing:-.4, lineHeight:1 }}>{user ? "Mes abonnements" : t("activityTitle")}</h2>
                      <div style={{ fontSize:13, color:"var(--c-text-3)", fontFamily:"var(--f-ui)", marginTop:6 }}>{t("activityTag")}</div>
                    </div>
                  </div>
                </div>
                <div style={{ display:"flex", flexDirection:"column", gap:8 }}>
                  {activityFeed.slice(0, 10).map((item) => (
                    <ActivityItem key={`${item.user_id}-${item.game_id}-${item.updated_at}`} item={item} onClick={g=>setSelected(g)} onUserClick={openUserProfile} />
                  ))}
                </div>
              </div>
            )}

            {/* ── TOP REVIEWS ── */}
            {topReviews.length > 0 && (
              <div style={{ marginTop:72 }}>
                <div className="sect-divider" style={{ marginTop:0, marginBottom:40 }} />
                <div style={{ display:"flex", justifyContent:"space-between", alignItems:"flex-end", marginBottom:28 }}>
                  <div className="sect-h">
                    <div>
                      <h2 style={{ fontFamily:"var(--f-display)", fontWeight:800, fontSize:26, color:th.textHigh, letterSpacing:-.4, lineHeight:1 }}>Top critiques</h2>
                      <div style={{ fontSize:13, color:"var(--c-text-3)", fontFamily:"var(--f-ui)", marginTop:6 }}>Communauté</div>
                    </div>
                  </div>
                </div>
                <div style={{ display:"flex", flexDirection:"column", gap:10 }}>
                  {topReviews.map((rv, i) => {
                    const likeKey = `${rv.reviewer_id}_${rv.game_id}`;
                    const liked = topReviewMyLikes.has(likeKey);
                    const displayName = rv.user_display || rv.reviewer_username || "Joueur";
                    const toggleLike = async () => {
                      if (!user) { setShowAuth(true); return; }
                      if (user.id === rv.reviewer_id) return;
                      const nowLiked = !liked;
                      setTopReviewMyLikes(prev => {
                        const next = new Set(prev);
                        nowLiked ? next.add(likeKey) : next.delete(likeKey);
                        return next;
                      });
                      setTopReviews(prev => prev.map(r =>
                        r.reviewer_id === rv.reviewer_id && r.game_id === rv.game_id
                          ? { ...r, like_count: (r.like_count || 0) + (nowLiked ? 1 : -1) }
                          : r
                      ));
                      if (nowLiked) {
                        const { error } = await supabase.from("likes").insert({ game_id: rv.game_id, user_id: user.id, reviewer_id: rv.reviewer_id });
                        if (error) console.error("like:", error);
                      } else {
                        const { error } = await supabase.from("likes").delete().eq("game_id", rv.game_id).eq("user_id", user.id).eq("reviewer_id", rv.reviewer_id);
                        if (error) console.error("unlike:", error);
                      }
                    };
                    return (
                    <div key={rv.reviewer_id + rv.game_id} style={{ display:"flex", gap:16, padding:"16px 18px", borderRadius:10, border:"1px solid var(--c-border-s)", background:"var(--c-el)", alignItems:"flex-start" }}>
                      {/* Rank */}
                      <div style={{ flexShrink:0, width:28, textAlign:"center", paddingTop:4 }}>
                        <span style={{ fontFamily:"var(--f-mono)", fontWeight:700, fontSize:14, color: i < 3 ? "#fff" : "var(--c-text-4)" }}>
                          {String(i + 1).padStart(2, "0")}
                        </span>
                      </div>
                      {/* Cover */}
                      <div style={{ flexShrink:0, width:44, height:58, borderRadius:8, overflow:"hidden", background:"rgba(255,255,255,.06)" }}>
                        {rv.game_cover && <img src={rv.game_cover.replace("t_thumb","t_cover_small")} alt="" loading="lazy" style={{ width:"100%", height:"100%", objectFit:"cover" }} />}
                      </div>
                      {/* Content */}
                      <div style={{ flex:1, minWidth:0 }}>
                        <div style={{ display:"flex", alignItems:"center", gap:10, marginBottom:6, flexWrap:"wrap" }}>
                          <span style={{ fontFamily:"var(--f-ui)", fontWeight:700, fontSize:13, color:"rgba(255,255,255,.75)", cursor:"pointer" }}
                            onClick={() => openUserProfile(displayName)}>
                            {displayName}
                          </span>
                          <span style={{ color:"rgba(255,255,255,.18)", fontSize:11 }}>sur</span>
                          <span style={{ fontFamily:"var(--f-ui)", fontWeight:700, fontSize:13, color:"rgba(255,255,255,.55)" }}>
                            {rv.game_title}
                          </span>
                          {rv.rating && (
                            <span style={{ fontFamily:"var(--f-mono)", fontWeight:700, fontSize:12, color:rc(rv.rating) }}>{rv.rating}/10</span>
                          )}
                        </div>
                        {rv.comment && (
                          <p style={{ margin:0, fontSize:13, color:"rgba(255,255,255,.42)", lineHeight:1.55, fontFamily:"var(--f-body)", display:"-webkit-box", WebkitLineClamp:2, WebkitBoxOrient:"vertical", overflow:"hidden" }}>
                            {rv.comment}
                          </p>
                        )}
                      </div>
                      {/* Like button — interactive */}
                      <button onClick={toggleLike} aria-pressed={liked} aria-label="J'aime" style={{ flexShrink:0, background:"transparent", border:`1px solid ${liked ? "rgba(239,68,68,.5)" : "var(--c-border)"}`, borderRadius:8, padding:"5px 10px", fontSize:13, display:"flex", alignItems:"center", gap:6, color: liked ? "#ef4444" : "var(--c-text-3)", fontFamily:"var(--f-mono)", fontWeight:700, cursor:"pointer", transition:"color .15s, border-color .15s" }}>
                        <svg width="14" height="14" viewBox="0 0 24 24" fill={liked ? "currentColor" : "none"} stroke="currentColor" strokeWidth="2" strokeLinejoin="round" style={{ transition:"transform .15s", transform: liked ? "scale(1.1)" : "none" }}><path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1-1.1a5.5 5.5 0 0 0-7.8 7.8l1 1.1L12 21l7.8-7.5 1-1.1a5.5 5.5 0 0 0 0-7.8z"/></svg>
                        <span>{rv.like_count || 0}</span>
                      </button>
                    </div>
                    );
                  })}
                </div>
              </div>
            )}

          </div>
        )}

        {/* ══ EXPLORE ══ */}
        {tab==="explore" && (
          <div className="fu" style={{ paddingTop:42 }}>
            {/* Header */}
            <div style={{ marginBottom:32, paddingBottom:28, borderBottom:"1px solid rgba(255,255,255,.05)" }}>
              <div className="explore-hdr" style={{ display:"flex", justifyContent:"space-between", alignItems:"flex-start", flexWrap:"wrap", gap:20, marginBottom:20 }}>
                <div className="sect-h">
                  <div>
                    <h2 style={{ fontFamily:"var(--f-display)", fontWeight:800, fontSize:30, color:th.textHigh, letterSpacing:-.4, lineHeight:1 }}>{t("exploreTitle")}</h2>
                    <div style={{ fontSize:13, color:"var(--c-text-3)", fontFamily:"var(--f-ui)", marginTop:6 }}>{t("igdbTag")}</div>
                  </div>
                </div>
                {/* Search bar + suggestions */}
                <div ref={suggRef} className="explore-search" style={{ position:"relative", flexShrink:0 }}>
                  <input ref={searchInputRef} value={searchQ} type="search" aria-label={t("searchPlaceholder")}
                    onChange={e=>{ setSearchQ(e.target.value); setShowSuggestions(true); }}
                    onFocus={e=>{ e.target.style.borderColor="rgba(255,107,53,.48)"; e.target.style.background="rgba(255,255,255,.06)"; e.target.style.boxShadow="0 0 0 3px rgba(255,107,53,.09)"; setShowSuggestions(true); }}
                    onBlur={e=>{ e.target.style.borderColor="rgba(255,255,255,.09)"; e.target.style.background="rgba(255,255,255,.04)"; e.target.style.boxShadow="none"; }}
                    onKeyDown={e=>{ if(e.key==="Escape"){ setShowSuggestions(false); e.target.blur(); } }}
                    placeholder={t("searchPlaceholder")}
                    style={{ background:"rgba(255,255,255,.04)", border:"1px solid rgba(255,255,255,.09)", borderRadius:14, color:"rgba(255,255,255,.88)", padding:"12px 46px 12px 46px", fontSize:14, width:320, outline:"none", transition:"all .22s" }}
                  />
                  <span style={{ position:"absolute", left:16, top:"50%", transform:"translateY(-50%)", color:"rgba(255,255,255,.22)", fontSize:17 }}>⌕</span>
                  {(loadingEx || suggLoading)
                    ? <div className="spin" style={{ position:"absolute", right:14, top:"50%", transform:"translateY(-50%)" }} />
                    : searchQ.length === 0 && <span style={{ position:"absolute", right:14, top:"50%", transform:"translateY(-50%)", fontSize:11, color:"rgba(255,255,255,.14)", fontFamily:"var(--f-ui)" }}>⌘K</span>
                  }
                  {/* Suggestions dropdown */}
                  {showSuggestions && suggestions.length > 0 && (
                    <div style={{ position:"absolute", top:"calc(100% + 6px)", left:0, right:0, background:th.bgModal, border:`1px solid ${th.border}`, borderRadius:14, overflow:"hidden", zIndex:200, boxShadow:"0 24px 60px rgba(0,0,0,.45)" }}>
                      {/* Popular when no query */}
                      {suggestions.map((s, i) => (
                        <div key={s.id}
                          onMouseDown={e=>{ e.preventDefault(); setSearchQ(s.title); setShowSuggestions(false); setSelected(null); }}
                          style={{ display:"flex", alignItems:"center", gap:12, padding:"9px 14px", cursor:"pointer", borderBottom: i < suggestions.length-1 ? "1px solid rgba(255,255,255,.04)" : "none", transition:"background .15s" }}
                          onMouseEnter={e=>e.currentTarget.style.background="rgba(255,107,53,.08)"}
                          onMouseLeave={e=>e.currentTarget.style.background="transparent"}>
                          <div style={{ width:28, height:38, borderRadius:5, overflow:"hidden", background:"rgba(255,255,255,.06)", flexShrink:0 }}>
                            {s.cover && <img src={s.cover} alt="" style={{ width:"100%", height:"100%", objectFit:"cover" }} />}
                          </div>
                          <div style={{ flex:1, minWidth:0 }}>
                            <div style={{ fontFamily:"var(--f-ui)", fontWeight:700, fontSize:13, color:"rgba(255,255,255,.82)", overflow:"hidden", textOverflow:"ellipsis", whiteSpace:"nowrap" }}>{s.title}</div>
                            <div style={{ fontSize:11, color:"rgba(255,255,255,.24)", fontFamily:"var(--f-body)" }}>{s.genre}{s.genre && s.year ? " · " : ""}{s.year !== "—" ? s.year : ""}</div>
                          </div>
                          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="rgba(255,255,255,.2)" strokeWidth="2" strokeLinecap="round"><line x1="5" y1="12" x2="19" y2="12"/><polyline points="12 5 19 12 12 19"/></svg>
                        </div>
                      ))}
                      {/* Popular suggestions quand query vide */}
                      <div style={{ padding:"8px 14px", borderTop:"1px solid rgba(255,255,255,.04)", display:"flex", gap:6, flexWrap:"wrap" }}>
                        {POPULAR_QUERIES.slice(0,5).map(q => (
                          <button key={q} onMouseDown={e=>{ e.preventDefault(); setSearchQ(q); setShowSuggestions(false); }}
                            style={{ background:"rgba(255,255,255,.04)", border:"1px solid rgba(255,255,255,.07)", borderRadius:99, padding:"3px 10px", fontSize:11, color:"rgba(255,255,255,.35)", fontFamily:"var(--f-ui)", fontWeight:600, cursor:"pointer", transition:"all .15s" }}
                            onMouseEnter={e=>{e.currentTarget.style.borderColor="rgba(255,107,53,.3)";e.currentTarget.style.color="#ff6b35";}}
                            onMouseLeave={e=>{e.currentTarget.style.borderColor="rgba(255,255,255,.07)";e.currentTarget.style.color="rgba(255,255,255,.35)";}}>
                            {q}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                  {/* Popular shown on focus with empty query */}
                  {showSuggestions && suggestions.length === 0 && searchQ.length === 0 && (
                    <div style={{ position:"absolute", top:"calc(100% + 6px)", left:0, right:0, background:th.bgModal, border:`1px solid ${th.border}`, borderRadius:14, padding:"10px 14px", zIndex:200, boxShadow:"0 24px 60px rgba(0,0,0,.45)" }}>
                      <div style={{ fontSize:13, color:th.textFaint, fontFamily:"var(--f-ui)", fontWeight:500, letterSpacing:0, marginBottom:8 }}>Populaire</div>
                      <div style={{ display:"flex", gap:6, flexWrap:"wrap" }}>
                        {POPULAR_QUERIES.map(q => (
                          <button key={q} onMouseDown={e=>{ e.preventDefault(); setSearchQ(q); setShowSuggestions(false); }}
                            style={{ background:"rgba(255,255,255,.04)", border:"1px solid rgba(255,255,255,.07)", borderRadius:99, padding:"4px 12px", fontSize:12, color:"rgba(255,255,255,.4)", fontFamily:"var(--f-ui)", fontWeight:600, cursor:"pointer", transition:"all .15s" }}
                            onMouseEnter={e=>{e.currentTarget.style.borderColor="rgba(255,107,53,.3)";e.currentTarget.style.color="#ff6b35";}}
                            onMouseLeave={e=>{e.currentTarget.style.borderColor="rgba(255,255,255,.07)";e.currentTarget.style.color="rgba(255,255,255,.4)";}}>
                            {q}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </div>
              {/* Platform chips — scrollable bar with arrows */}
              <div style={{ display:"flex", alignItems:"center", gap:6 }}>
                <button onClick={()=>scrollPlat(-1)} style={{ flexShrink:0, width:28, height:28, borderRadius:"50%", background:"rgba(255,255,255,.04)", border:"1px solid rgba(255,255,255,.08)", color:"rgba(255,255,255,.4)", cursor:"pointer", display:"flex", alignItems:"center", justifyContent:"center", fontSize:16, lineHeight:1, transition:"all .2s" }}
                  onMouseEnter={e=>{e.currentTarget.style.background="rgba(255,107,53,.12)";e.currentTarget.style.borderColor="rgba(255,107,53,.3)";e.currentTarget.style.color="#ff6b35";}}
                  onMouseLeave={e=>{e.currentTarget.style.background="rgba(255,255,255,.04)";e.currentTarget.style.borderColor="rgba(255,255,255,.08)";e.currentTarget.style.color="rgba(255,255,255,.4)";}}>‹</button>
                <div ref={platScrollRef} style={{ display:"flex", gap:7, overflowX:"auto", scrollbarWidth:"none", msOverflowStyle:"none", flex:1, maskImage:"linear-gradient(to right,transparent 0%,black 6%,black 94%,transparent 100%)", WebkitMaskImage:"linear-gradient(to right,transparent 0%,black 6%,black 94%,transparent 100%)" }}>
                  {PLATFORMS_FILTER.map(p=><button key={p} className={`chip ${platFilter===p?"on":""}`} style={{ flexShrink:0 }} onClick={()=>setPlatFilter(p)}>{p}</button>)}
                </div>
                <button onClick={()=>scrollPlat(1)} style={{ flexShrink:0, width:28, height:28, borderRadius:"50%", background:"rgba(255,255,255,.04)", border:"1px solid rgba(255,255,255,.08)", color:"rgba(255,255,255,.4)", cursor:"pointer", display:"flex", alignItems:"center", justifyContent:"center", fontSize:16, lineHeight:1, transition:"all .2s" }}
                  onMouseEnter={e=>{e.currentTarget.style.background="rgba(255,107,53,.12)";e.currentTarget.style.borderColor="rgba(255,107,53,.3)";e.currentTarget.style.color="#ff6b35";}}
                  onMouseLeave={e=>{e.currentTarget.style.background="rgba(255,255,255,.04)";e.currentTarget.style.borderColor="rgba(255,255,255,.08)";e.currentTarget.style.color="rgba(255,255,255,.4)";}}>›</button>
              </div>
            </div>

            {loadingEx ? (
              <div style={{ display:"grid", gridTemplateColumns:"repeat(auto-fill,minmax(155px,1fr))", gap:12 }}>
                {Array.from({length:12}).map((_,i)=><Skel key={i}/>)}
              </div>
            ) : exploreGames.length===0 ? (
              <div style={{ textAlign:"center", padding:"70px 0", color:"rgba(255,255,255,.2)", fontFamily:"var(--f-display)" }}>
                {t("noResults").replace("{q}", searchQ)}
              </div>
            ) : (
              <>
                <div style={{ display:"grid", gridTemplateColumns:"repeat(auto-fill,minmax(155px,1fr))", gap:12 }}>
                  {exploreGames.map(g=><GameCard key={g.id} game={g} onClick={setSelected} userRating={userRatings[g.id]?.rating}/>)}
                </div>
                <div ref={sentinelRef} style={{ height:60, display:"flex", alignItems:"center", justifyContent:"center", marginTop:8 }}>
                  {loadingMoreEx && <div className="spin" />}
                  {!hasMoreEx && exploreGames.length>0 && <span style={{ color:"rgba(255,255,255,.15)", fontSize:12, fontFamily:"var(--f-display)" }}>{t("endResults")}</span>}
                </div>
              </>
            )}
          </div>
        )}

        {/* ══ DISCOVER ══ */}
        {tab==="discover" && (
          <div className="fu" style={{ paddingTop:42 }}>
            <div style={{ paddingBottom:28, borderBottom:"1px solid rgba(255,255,255,.04)", marginBottom:38 }}>
              <div className="section-label">{t("discoverTag")}</div>
              <h2 className="section-title" style={{ marginBottom:10 }}>{t("discoverTitle")}</h2>
              <p style={{ color:"rgba(255,255,255,.24)", fontSize:14, fontFamily:"var(--f-body)", lineHeight:1.7 }}>{t("discoverDesc")}</p>
            </div>

            <div style={{ marginBottom:38 }}>
              <div style={{ fontSize:13, color:"var(--c-text-3)", fontFamily:"var(--f-ui)", fontWeight:500, letterSpacing:0, marginBottom:13 }}>{t("yourTastes")}</div>
              <div style={{ display:"flex", gap:8, flexWrap:"wrap" }}>
                {ALL_TAGS.map(t=>{
                  const on=activeTags.includes(t);
                  return <button key={t} className={`tag ${on?"on":""}`} onClick={()=>setActiveTags(p=>on?p.filter(x=>x!==t):[...p,t])}>#{t}</button>;
                })}
              </div>
            </div>

            {activeTags.length>0 && (
              <div>
                <div style={{ display:"flex", alignItems:"center", gap:10, marginBottom:18 }}>
                  <div style={{ fontSize:13, color:"var(--c-text-3)", fontFamily:"var(--f-ui)", fontWeight:500, letterSpacing:0 }}>
                    {loadingDisco?t("searching"):`${discoGames.length} jeux`}
                  </div>
                  {loadingDisco && <div className="spin"/>}
                </div>
                {!loadingDisco && discoGames.length>0 ? (
                  <>
                    <div style={{ display:"grid", gridTemplateColumns:"repeat(auto-fill,minmax(155px,1fr))", gap:12 }}>
                      {discoGames.map(g=><GameCard key={g.id} game={g} onClick={setSelected} userRating={userRatings[g.id]?.rating}/>)}
                    </div>
                    <div ref={discoSentinelRef} style={{ height:60, display:"flex", alignItems:"center", justifyContent:"center", marginTop:8 }}>
                      {loadingMoreDisco && <div className="spin"/>}
                      {!hasMoreDisco && <span style={{ color:"rgba(255,255,255,.15)", fontSize:12, fontFamily:"var(--f-display)" }}>{t("endResults")}</span>}
                    </div>
                  </>
                ) : !loadingDisco ? (
                  <div style={{ color:"rgba(255,255,255,.25)", fontSize:14, borderLeft:"2px solid rgba(255,107,53,.3)", paddingLeft:16 }}>{t("noDiscoResults")}</div>
                ) : null}
              </div>
            )}
            {activeTags.length===0 && (
              <div style={{ textAlign:"center", padding:"60px 0", color:"rgba(255,255,255,.14)" }}>
                <div style={{ width:64, height:64, borderRadius:16, background:"rgba(255,107,53,.05)", border:"1px solid rgba(255,107,53,.1)", display:"flex", alignItems:"center", justifyContent:"center", margin:"0 auto 16px", fontSize:26 }}>◎</div>
                <div style={{ fontFamily:"var(--f-display)", fontSize:14, fontWeight:600 }}>{t("pickTastes")}</div>
              </div>
            )}
          </div>
        )}

        {/* ══ PROFILE ══ */}
        {tab==="profile" && (
          <div className="fu" style={{ paddingTop:42 }}>
            {!user ? (
              <div style={{ textAlign:"center", padding:"100px 0" }}>
                
                <h2 style={{ fontFamily:"var(--f-display)", fontWeight:800, fontSize:28, color:"#fff", marginBottom:10, letterSpacing:"-.5px" }}>{t("profileWaiting")}</h2>
                <p style={{ color:"rgba(255,255,255,.28)", marginBottom:28, fontSize:15, fontFamily:"var(--f-body)", lineHeight:1.7 }}>{t("profileLoginDesc")}</p>
                <button className="btn" onClick={()=>setShowAuth(true)} style={{ padding:"13px 36px", fontSize:15 }}>{t("loginArrow")}</button>
              </div>
            ) : (
              <div className="profile-content">
                {/* Profile banner */}
                <div className="profile-banner" style={{ marginBottom:28 }}>
                  <div style={{ display:"flex", gap:22, alignItems:"center", flexWrap:"wrap", position:"relative", zIndex:1 }}>
                    {/* Avatar */}
                    <div onClick={()=>setShowSettings(true)} title="Changer l'avatar" style={{ width:72, height:72, borderRadius:18, background:"#ff6b35", display:"flex", alignItems:"center", justifyContent:"center", flexShrink:0, cursor:"pointer", overflow:"hidden", position:"relative" }}>
                      {profileAvatar
                        ? <img src={profileAvatar} alt="avatar" style={{ width:"100%", height:"100%", objectFit:"cover" }} />
                        : <svg viewBox="0 0 24 24" width="38" height="38" fill="none" stroke="#140800" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="2" y="6" width="20" height="12" rx="4"/><line x1="8" y1="9" x2="8" y2="15"/><line x1="5" y1="12" x2="11" y2="12"/><circle cx="16" cy="10" r="1.2" fill="#140800" stroke="none"/><circle cx="19" cy="12" r="1.2" fill="#140800" stroke="none"/><circle cx="16" cy="14" r="1.2" fill="#140800" stroke="none"/><circle cx="13" cy="12" r="1.2" fill="#140800" stroke="none"/></svg>
                      }
                    </div>
                    <div style={{ flex:1 }}>
                      <div style={{ fontSize:13, color:"var(--c-text-3)", fontFamily:"var(--f-ui)", letterSpacing:0, marginBottom:5 }}>{t("player")}</div>
                      <h2 style={{ fontFamily:"var(--f-display)", fontWeight:800, fontSize:20, color:"#fff", marginBottom:2, letterSpacing:-.2 }}>{profileUsername || t("player")}</h2>
                      {/* Stat cards in row */}
                      <div style={{ display:"flex", gap:10, flexWrap:"wrap" }}>
                        {profileStats.map(s=>{
                          const clickable = s.key !== "avg" && !(s.key === "playing" && s.v === 0) && !(s.key === "wish" && s.v === 0);
                          const handleClick = () => {
                            if (!clickable) return;
                            const refMap = { rated: profCollectionRef, list: profListRef, wish: profWishRef, playing: profPlayingRef };
                            refMap[s.key]?.current?.scrollIntoView({ behavior:"smooth", block:"start" });
                          };
                          return (
                          <div key={s.key} className="prof-stat-badge" onClick={handleClick}
                            style={{ background:"rgba(255,255,255,.05)", border:"1px solid rgba(255,255,255,.08)", borderRadius:12, padding:"10px 16px", display:"flex", alignItems:"center", gap:10, cursor: clickable ? "pointer" : "default", transition:"border-color .18s, background .18s" }}
                            onMouseEnter={e=>{ if(clickable){ e.currentTarget.style.borderColor="rgba(255,107,53,.4)"; e.currentTarget.style.background="rgba(255,107,53,.07)"; }}}
                            onMouseLeave={e=>{ if(clickable){ e.currentTarget.style.borderColor="rgba(255,255,255,.08)"; e.currentTarget.style.background="rgba(255,255,255,.05)"; }}}>
                            <div>
                              <div style={{ fontFamily:"var(--f-mono)", fontWeight:700, fontSize:20, color:"#fff", lineHeight:1 }}>{s.v}</div>
                              <div className="prof-stat-label" style={{ color:"rgba(255,255,255,.25)", fontSize:10, fontFamily:"var(--f-ui)", marginTop:2, letterSpacing:.3 }}>{s.l}</div>
                            </div>
                          </div>
                        );
                        })}
                        {myPioneerCount > 0 && (
                          <div title="Jeux que tu as été le premier à noter sur JoystickLog" style={{ background:"rgba(255,107,53,.06)", border:"1px solid rgba(255,107,53,.22)", borderRadius:12, padding:"10px 16px", display:"flex", alignItems:"center", gap:10 }}>
                            <div>
                              <div style={{ fontFamily:"var(--f-mono)", fontWeight:700, fontSize:20, color:"#ff8a5c", lineHeight:1 }}>{myPioneerCount}</div>
                              <div style={{ color:"var(--c-text-3)", fontSize:11, fontFamily:"var(--f-ui)", marginTop:3 }}>premier{myPioneerCount > 1 ? "s" : ""} avis</div>
                            </div>
                          </div>
                        )}
                        {streak > 0 && (
                          <div style={{ background:"rgba(255,107,53,.1)", border:"1px solid rgba(255,107,53,.3)", borderRadius:12, padding:"10px 16px", display:"flex", alignItems:"center", gap:10 }}>
                            <div>
                              <div style={{ fontFamily:"var(--f-mono)", fontWeight:700, fontSize:20, color:"#ff6b35", lineHeight:1 }}>{streak}</div>
                              <div style={{ color:"var(--c-text-3)", fontSize:11, fontFamily:"var(--f-ui)", marginTop:3 }}>jours d’affilée</div>
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Username edit */}
                <UsernameEdit user={user} profileUsername={profileUsername} setProfileUsername={setProfileUsername} t={t} />

                {/* Invite friends + shareable card */}
                <CommunityPanel username={profileUsername} userId={user.id} />

                {/* Coups de cœur — jeux notés 8+ */}
                {profileFavs.length > 0 && (
                  <div style={{ marginBottom:28 }}>
                    <div style={{ display:"flex", alignItems:"center", gap:10, marginBottom:14 }}>
                      <div style={{ fontSize:13, color:"var(--c-text-3)", fontFamily:"var(--f-ui)", letterSpacing:0, fontWeight:500 }}>Coups de cœur</div>
                      <div className="prof-muted" style={{ fontSize:11, color:"rgba(255,255,255,.2)", fontFamily:"var(--f-ui)" }}>· {profileFavs.length} jeu{profileFavs.length>1?"x":""}</div>
                    </div>
                    <div style={{ display:"flex", gap:10, overflowX:"auto", paddingBottom:6 }}>
                      {profileFavs.map(g => {
                        const r = userRatings[g.id]?.rating;
                        const rCol = rc(r);
                        const cover = g.cover ? (g.cover.startsWith("http") ? g.cover : `https:${g.cover.replace("t_thumb","t_cover_big")}`) : null;
                        return (
                          <div key={g.id} onClick={() => setSelected(g)} style={{ flexShrink:0, width:100, cursor:"pointer", position:"relative" }}>
                            <div className="prof-cover-ph" style={{ width:100, height:134, borderRadius:12, overflow:"hidden", background:"rgba(255,255,255,.06)", border:"1px solid rgba(255,255,255,.08)", position:"relative" }}>
                              {cover
                                ? <img src={cover} alt={g.title} loading="lazy" style={{ width:"100%", height:"100%", objectFit:"cover" }} />
                                : <div style={{ width:"100%", height:"100%", display:"flex", alignItems:"center", justifyContent:"center", fontSize:28 }} />
                              }
                              <div style={{ position:"absolute", bottom:6, right:6, background:rCol, borderRadius:7, padding:"2px 8px", fontFamily:"var(--f-display)", fontWeight:900, fontSize:12, color: r >= 9 ? "#0d0e14" : "#fff", boxShadow:"0 2px 8px rgba(0,0,0,.5)" }}>{r}/10</div>
                            </div>
                            <div className="prof-game-title" style={{ marginTop:7, fontSize:11, fontWeight:700, color:"rgba(255,255,255,.7)", fontFamily:"var(--f-ui)", lineHeight:1.2, textAlign:"center", overflow:"hidden", textOverflow:"ellipsis", whiteSpace:"nowrap" }}>{g.title}</div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Recommandations */}
                {profileRecs.length > 0 && (
                  <div style={{ marginBottom:28 }}>
                    <div style={{ display:"flex", alignItems:"center", gap:10, marginBottom:14 }}>
                      <div style={{ fontSize:13, color:"var(--c-text-3)", fontFamily:"var(--f-ui)", letterSpacing:0, fontWeight:500 }}>Recommandations</div>
                      <div className="prof-muted" style={{ fontSize:11, color:"rgba(255,255,255,.2)", fontFamily:"var(--f-ui)" }}>basées sur tes goûts</div>
                    </div>
                    <div style={{ display:"flex", gap:10, overflowX:"auto", paddingBottom:6 }}>
                      {profileRecs.map(g => {
                        const cover = g.cover ? (g.cover.startsWith("http") ? g.cover : `https:${g.cover.replace("t_thumb","t_cover_big")}`) : null;
                        return (
                          <div key={g.id} onClick={() => setSelected(g)} style={{ flexShrink:0, width:100, cursor:"pointer" }}>
                            <div className="prof-cover-ph" style={{ width:100, height:134, borderRadius:12, overflow:"hidden", background:"rgba(255,255,255,.06)", border:"1px solid rgba(167,139,250,.15)", position:"relative" }}>
                              {cover
                                ? <img src={cover} alt={g.title} style={{ width:"100%", height:"100%", objectFit:"cover" }} />
                                : <div style={{ width:"100%", height:"100%", display:"flex", alignItems:"center", justifyContent:"center", fontSize:28 }} />
                              }
                              {g.rating && (
                                <div style={{ position:"absolute", bottom:6, right:6, background:"rgba(167,139,250,.9)", borderRadius:7, padding:"2px 8px", fontFamily:"var(--f-display)", fontWeight:900, fontSize:11, color:"#fff", boxShadow:"0 2px 8px rgba(0,0,0,.5)" }}>{g.rating}</div>
                              )}
                            </div>
                            <div className="prof-game-title" style={{ marginTop:7, fontSize:11, fontWeight:700, color:"rgba(255,255,255,.6)", fontFamily:"var(--f-ui)", lineHeight:1.2, textAlign:"center", overflow:"hidden", textOverflow:"ellipsis", whiteSpace:"nowrap" }}>{g.title}</div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Rating distribution */}
                {Object.keys(userRatings).length > 0 && (
                  <div className="prof-card-bg" style={{ marginBottom:28, background:"rgba(255,255,255,.02)", border:"1px solid rgba(255,255,255,.06)", borderRadius:14, padding:"18px 20px" }}>
                    <div className="prof-section-label" style={{ fontSize:13, color:"var(--c-text-3)", fontFamily:"var(--f-ui)", letterSpacing:0, marginBottom:14 }}>{t("statsDistribution")}</div>
                    <div style={{ display:"flex", alignItems:"flex-end", gap:3, height:72 }}>
                      {[1,2,3,4,5,6,7,8,9,10].map(n => {
                        const count = ratingDistribution.counts[n];
                        const { maxC } = ratingDistribution;
                        const pct = (count/maxC)*100;
                        const col = rc(n);
                        return (
                          <div key={n} style={{ flex:1, display:"flex", flexDirection:"column", alignItems:"center", gap:3 }}>
                            <div style={{ width:"100%", height:50, display:"flex", alignItems:"flex-end" }}>
                              <div style={{ width:"100%", height:`${Math.max(6,pct)}%`, background:col, borderRadius:"3px 3px 0 0", opacity:count>0?0.85:0.12, transition:"height .4s ease" }} />
                            </div>
                            <div style={{ fontSize:9, color:col, fontWeight:700, fontFamily:"var(--f-display)", opacity:count>0?1:.3 }}>{n}</div>
                            {count>0 && <div style={{ fontSize:8, color:"rgba(255,255,255,.3)", fontFamily:"var(--f-ui)" }}>{count}</div>}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Status breakdown */}
                {Object.keys(userStatus).length > 0 && (
                  <div className="prof-card-bg" style={{ marginBottom:28, background:"rgba(255,255,255,.02)", border:"1px solid rgba(255,255,255,.06)", borderRadius:14, padding:"18px 20px" }}>
                    <div className="prof-section-label" style={{ fontSize:13, color:"var(--c-text-3)", fontFamily:"var(--f-ui)", letterSpacing:0, marginBottom:14 }}>{t("statsStatus")}</div>
                    <div style={{ display:"flex", flexDirection:"column", gap:10 }}>
                      {Object.entries(STATUS_CONFIG).map(([key, cfg]) => {
                        const count = Object.values(userStatus).filter(s=>s===key).length;
                        const total = Object.keys(userStatus).length;
                        const pct = total > 0 ? Math.round((count/total)*100) : 0;
                        return (
                          <div key={key} style={{ display:"flex", alignItems:"center", gap:10 }}>
                            <span style={{ fontSize:14, width:20, flexShrink:0 }}>{cfg.icon}</span>
                            <div style={{ flex:1 }}>
                              <div style={{ display:"flex", justifyContent:"space-between", marginBottom:5 }}>
                                <span style={{ fontSize:11, color:"rgba(255,255,255,.5)", fontFamily:"var(--f-ui)", fontWeight:600 }}>{cfg.label}</span>
                                <span style={{ fontSize:11, color:cfg.color, fontFamily:"var(--f-display)", fontWeight:700 }}>{count}</span>
                              </div>
                              <div style={{ height:5, background:"rgba(255,255,255,.06)", borderRadius:99, overflow:"hidden" }}>
                                <div style={{ width:`${pct}%`, height:"100%", background:cfg.color, borderRadius:99, transition:"width .5s ease", boxShadow:`0 0 6px ${cfg.color}66` }} />
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Badges */}
                <div className="prof-card-bg" style={{ marginBottom:28, background:"rgba(255,255,255,.02)", border:"1px solid rgba(255,255,255,.06)", borderRadius:14, padding:"18px 20px" }}>
                  <div className="prof-section-label" style={{ fontSize:13, color:"var(--c-text-3)", fontFamily:"var(--f-ui)", letterSpacing:0, marginBottom:14 }}>{t("badgesTag")}</div>
                  <div style={{ display:"flex", gap:8, flexWrap:"wrap" }}>
                    {BADGES_DEF.map(b => {
                      const earned = b.cond(userRatings, userStatus);
                      return (
                        <div key={b.id} title={b.label[lang]||b.label.fr}
                          style={{ display:"flex", alignItems:"center", gap:7, padding:"7px 13px", borderRadius:12, background: earned ? "rgba(255,107,53,.08)" : "rgba(255,255,255,.02)", border:`1px solid ${earned ? "rgba(255,107,53,.28)" : "rgba(255,255,255,.05)"}`, opacity: earned ? 1 : 0.38, transition:"all .2s" }}>
                          <span style={{ fontSize:16, filter: earned ? "none" : "grayscale(1)" }}>{b.icon}</span>
                          <span style={{ fontSize:11, fontWeight:700, color: earned ? "#ffd166" : "rgba(255,255,255,.3)", fontFamily:"var(--f-ui)" }}>{b.label[lang]||b.label.fr}</span>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* My Lists */}
                <div ref={profListRef} style={{ marginBottom:28 }}>
                  <div style={{ display:"flex", alignItems:"center", justifyContent:"space-between", marginBottom:14 }}>
                    <div className="sect-h">
                      <h3 style={{ fontFamily:"var(--f-display)", fontWeight:800, fontSize:18, color:"rgba(255,255,255,.7)", letterSpacing:-.3 }}>{t("listsTitle")} <span className="prof-muted" style={{ color:"rgba(255,255,255,.2)", fontWeight:600 }}>· {userLists.length}</span></h3>
                    </div>
                    {!showCreateList && (
                      <button onClick={()=>setShowCreateList(true)} style={{ background:"rgba(255,107,53,.08)", border:"1px solid rgba(255,107,53,.22)", borderRadius:10, color:"rgba(255,107,53,.85)", cursor:"pointer", fontSize:12, padding:"7px 14px", fontFamily:"var(--f-ui)", fontWeight:700 }}>+ {t("createList")}</button>
                    )}
                  </div>
                  {showCreateList && (
                    <div style={{ display:"flex", gap:8, marginBottom:12 }}>
                      <input value={newListName} onChange={e=>setNewListName(e.target.value)} onKeyDown={e=>e.key==="Enter"&&createList()} placeholder={t("listNamePlaceholder")} autoFocus
                        className="prof-input" style={{ flex:1, background:"rgba(255,255,255,.05)", border:"1px solid rgba(255,255,255,.1)", borderRadius:10, color:"#fff", padding:"9px 14px", fontSize:14, fontFamily:"var(--f-ui)", outline:"none" }}
                        onFocus={e=>{e.target.style.borderColor="rgba(255,107,53,.45)";}}
                        onBlur={e=>{e.target.style.borderColor="rgba(255,255,255,.1)";}}
                      />
                      <button onClick={createList} style={{ background:"rgba(255,107,53,.12)", border:"1px solid rgba(255,107,53,.28)", borderRadius:10, color:"#ff6b35", cursor:"pointer", fontSize:14, padding:"9px 16px", fontFamily:"var(--f-ui)", fontWeight:700 }}>+</button>
                      <button onClick={()=>{setShowCreateList(false);setNewListName("");}} className="prof-cancel-btn" style={{ background:"rgba(255,255,255,.04)", border:"1px solid rgba(255,255,255,.08)", borderRadius:10, color:"rgba(255,255,255,.4)", cursor:"pointer", fontSize:14, padding:"9px 14px", fontFamily:"var(--f-ui)" }}>✕</button>
                    </div>
                  )}
                  {userLists.length === 0 ? (
                    <div className="prof-empty" style={{ color:"rgba(255,255,255,.2)", fontSize:13, fontFamily:"var(--f-body)", textAlign:"center", padding:"20px 0", borderRadius:12, background:"rgba(255,255,255,.015)", border:"1px dashed rgba(255,255,255,.05)" }}>{t("noLists")}</div>
                  ) : (
                    <div style={{ display:"flex", flexDirection:"column", gap:6 }}>
                      {userLists.map(list => (
                        <div key={list.id} className="prof-list-item" style={{ display:"flex", alignItems:"center", gap:12, padding:"12px 16px", borderRadius:11, background:"rgba(255,255,255,.025)", border:"1px solid rgba(255,255,255,.055)" }}>
                          <span style={{ flex:1, fontSize:14, fontWeight:600, color:"rgba(255,255,255,.75)", fontFamily:"var(--f-ui)" }}>{list.name}</span>
                          <span className="prof-muted" style={{ fontSize:11, color:"rgba(255,255,255,.2)", fontFamily:"var(--f-body)" }}>{new Date(list.created_at).toLocaleDateString()}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* En cours de jeu */}
                {playingGames.length>0 && (
                  <div ref={profPlayingRef} style={{ marginBottom:32 }}>
                    <div className="sect-h" style={{ marginBottom:18 }}>
                      <h3 style={{ fontFamily:"var(--f-display)", fontWeight:800, fontSize:18, color:"rgba(255,255,255,.7)", letterSpacing:-.3 }}>
                        En cours <span className="prof-muted" style={{ color:"rgba(255,255,255,.2)", fontWeight:600 }}>· {playingGames.length}</span>
                      </h3>
                    </div>
                    <div style={{ display:"grid", gridTemplateColumns:"repeat(auto-fill,minmax(120px,1fr))", gap:11 }}>
                      {playingGames.map(g => {
                        const cover = g.cover ? (g.cover.startsWith("http") ? g.cover : `https:${g.cover.replace("t_thumb","t_cover_big")}`) : null;
                        return (
                          <div key={g.id} onClick={()=>{ setScrollToReview(false); setSelected(g); }} style={{ cursor:"pointer", position:"relative" }}>
                            <div style={{ aspectRatio:"2/3", borderRadius:12, overflow:"hidden", background:"rgba(255,255,255,.06)", border:"2px solid rgba(255,107,53,.35)", position:"relative" }}>
                              {cover
                                ? <img src={cover} alt={g.title} loading="lazy" style={{ width:"100%", height:"100%", objectFit:"cover" }} />
                                : <div style={{ width:"100%", height:"100%", display:"flex", alignItems:"center", justifyContent:"center", fontSize:32 }} />
                              }
                              <div style={{ position:"absolute", top:6, right:6, background:"#ff6b35", borderRadius:6, padding:"2px 7px", fontSize:9, fontWeight:800, fontFamily:"var(--f-ui)", color:"#fff", letterSpacing:.5 }}>EN COURS</div>
                            </div>
                            <div style={{ marginTop:7, fontSize:11, fontWeight:700, color:"rgba(255,255,255,.7)", fontFamily:"var(--f-ui)", lineHeight:1.2, textAlign:"center", overflow:"hidden", textOverflow:"ellipsis", whiteSpace:"nowrap" }}>{g.title}</div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Wishlist */}
                {wishlistGames.length>0 && (
                  <div ref={profWishRef} style={{ marginBottom:40 }}>
                    <div className="sect-h" style={{ marginBottom:18 }}>
                      <h3 style={{ fontFamily:"var(--f-display)", fontWeight:800, fontSize:18, color:"rgba(255,255,255,.7)", letterSpacing:-.3 }}>
                        {t("wishlistSection")} <span className="prof-muted" style={{ color:"rgba(255,255,255,.2)", fontWeight:600 }}>· {wishlistGames.length}</span>
                      </h3>
                    </div>
                    <div style={{ display:"grid", gridTemplateColumns:"repeat(auto-fill,minmax(140px,1fr))", gap:11 }}>
                      {wishlistGames.map(g=><GameCard key={g.id} game={g} onClick={setSelected} userRating={userRatings[g.id]?.rating}/>)}
                    </div>
                  </div>
                )}

                {/* Collection */}
                <div ref={profCollectionRef} className="sect-h" style={{ marginBottom:18 }}>
                  <h3 style={{ fontFamily:"var(--f-display)", fontWeight:800, fontSize:18, color:"rgba(255,255,255,.7)", letterSpacing:-.3 }}>
                    {t("collection")} <span className="prof-muted" style={{ color:"rgba(255,255,255,.2)", fontWeight:600 }}>· {Object.keys(userRatings).length}</span>
                  </h3>
                </div>

                {Object.keys(userRatings).length===0 ? (
                  <div className="prof-empty" style={{ textAlign:"center", padding:"60px 0", color:"rgba(255,255,255,.15)", borderRadius:18, background:"rgba(255,255,255,.015)", border:"1px dashed rgba(255,255,255,.06)" }}>
                    <div style={{ fontFamily:"var(--f-display)", fontSize:15, fontWeight:700, marginBottom:6 }}>{t("noRated")}</div>
                    <div style={{ fontSize:13, color:"rgba(255,255,255,.1)", marginBottom:20 }}>{t("startExplore")}</div>
                    <button onClick={()=>setTab("explore")} style={{ background:"rgba(255,107,53,.08)", border:"1px solid rgba(255,107,53,.25)", borderRadius:10, color:"#ff6b35", cursor:"pointer", fontSize:13, padding:"9px 22px", fontFamily:"var(--f-ui)", fontWeight:700 }}>{t("exploreArrow")}</button>
                  </div>
                ) : (
                  <div style={{ display:"flex", flexDirection:"column", gap:8 }}>
                    {allRatedGames.map(g=>{
                      const rv=userRatings[g.id];
                      const st=userStatus[g.id];
                      const col=rc(rv.rating);
                      return (
                        <div key={g.id} className="row" onClick={()=>{ setScrollToReview(!!rv.comment); setSelected(g); }} style={{ padding:"14px 18px", display:"flex", gap:16, alignItems:"center" }}>
                          <div style={{ width:44, height:58, borderRadius:9, overflow:"hidden", flexShrink:0, border:"1px solid rgba(255,255,255,.07)", boxShadow:"0 4px 16px rgba(0,0,0,.4)" }}>
                            {g.cover ? <img src={g.cover} alt="" style={{ width:"100%", height:"100%", objectFit:"cover" }} onError={e=>e.target.style.opacity=0}/> : <div style={{ width:"100%", height:"100%", background:"#1a1208", display:"flex", alignItems:"center", justifyContent:"center" }}>🎮</div>}
                          </div>
                          <div style={{ flex:1, minWidth:0 }}>
                            <div className="prof-row-title" style={{ color:"rgba(255,255,255,.85)", fontWeight:700, fontSize:14, fontFamily:"var(--f-display)", marginBottom:3, overflow:"hidden", textOverflow:"ellipsis", whiteSpace:"nowrap" }}>{g.title}</div>
                            <div style={{ display:"flex", alignItems:"center", gap:8, flexWrap:"wrap" }}>
                              <span className="prof-row-meta" style={{ color:"rgba(255,255,255,.22)", fontSize:11, fontFamily:"var(--f-body)" }}>{g.platform?.split("(")[0].trim()} · {g.year}</span>
                              {st && <span style={{ color:STATUS_CONFIG[st]?.color, fontSize:11, background:`${STATUS_CONFIG[st]?.color}15`, border:`1px solid ${STATUS_CONFIG[st]?.color}30`, borderRadius:5, padding:"1px 8px", fontFamily:"var(--f-ui)", fontWeight:600 }}>{STATUS_CONFIG[st]?.icon} {t(`s_${st}`)}</span>}
                            </div>
                            {rv.comment && <div className="prof-row-meta" style={{ color:"rgba(255,255,255,.22)", fontSize:12, marginTop:5, fontStyle:"italic", overflow:"hidden", textOverflow:"ellipsis", whiteSpace:"nowrap" }}>“{rv.comment.length>65?rv.comment.slice(0,65)+"…":rv.comment}”</div>}
                          </div>
                          {/* Rating pill */}
                          <div style={{ flexShrink:0, background:`${col}18`, border:`1px solid ${col}44`, borderRadius:10, padding:"6px 12px", textAlign:"center" }}>
                            <div style={{ fontFamily:"var(--f-display)", fontWeight:800, fontSize:18, color:col, lineHeight:1 }}>{rv.rating}</div>
                            <div style={{ fontSize:9, color:"rgba(255,255,255,.2)", fontFamily:"var(--f-ui)", marginTop:2 }}>/10</div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Game page */}
      {selected && (
        <GamePage
          key={selected.id}
          game={selected}
          onClose={()=>{ setSelected(null); setScrollToReview(false); }}
          onNavigate={g=>{ setScrollToReview(false); setSelected(formatGame(g)); }}
          scrollToReview={scrollToReview}
          user={user}
          userRatings={userRatings}
          setUserRatings={setUserRatings}
          userStatus={userStatus}
          setUserStatus={setUserStatus}
          onAuthRequired={()=>{ setSelected(null); setShowAuth(true); }}
          username={profileUsername}
          userLists={userLists}
          lang={lang}
          onUserClick={openUserProfile}
          t={t}
        />
      )}
      {/* ── FOOTER ── */}
      {!selected && (
        <footer className="site-footer main-container">
          <div style={{ display:"flex", flexWrap:"wrap", alignItems:"center", justifyContent:"space-between", gap:16 }}>
            <div style={{ display:"flex", alignItems:"center", gap:10 }}>
              <span style={{ fontFamily:"var(--f-display)", fontWeight:800, fontSize:15, color:"rgba(255,255,255,.55)", letterSpacing:"-.3px" }}>JoystickLog</span>
              <span style={{ color:"rgba(255,255,255,.12)", fontSize:12 }}>·</span>
              <span style={{ fontSize:11, color:"rgba(255,255,255,.18)", fontFamily:"var(--f-ui)" }}>© {new Date().getFullYear()}</span>
            </div>
            <div style={{ display:"flex", gap:20, flexWrap:"wrap" }}>
              <a className="site-footer" href="/classements">Classements et sorties</a>
              <a className="site-footer" href="/recap">Mon année</a>
              <button className="site-footer" onClick={()=>setLegalModal("tos")}>Conditions d’utilisation</button>
              <button className="site-footer" onClick={()=>setLegalModal("privacy")}>Confidentialité</button>
              <button className="site-footer" onClick={()=>setLegalModal("legal")}>Mentions légales</button>
              <a className="site-footer" href="mailto:contact@joystick-log.com">contact@joystick-log.com</a>
            </div>
          </div>
        </footer>
      )}

      {/* ── MOBILE BOTTOM NAV ── */}
      <nav className="mob-nav-bar">
        <button className={`mob-nav-btn${tab==="home"?" active":""}`} onClick={()=>setTab("home")}>
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 9l9-7 9 7v11a2 2 0 01-2 2H5a2 2 0 01-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/></svg>
          <span>{t("home")}</span>
        </button>
        <button className={`mob-nav-btn${tab==="explore"?" active":""}`} onClick={()=>setTab("explore")}>
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
          <span>{t("explore")}</span>
        </button>
        <button className={`mob-nav-btn${tab==="discover"?" active":""}`} onClick={()=>setTab("discover")}>
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polygon points="3 11 22 2 13 21 11 13 3 11"/></svg>
          <span>{t("discover")}</span>
        </button>
        <button className={`mob-nav-btn${tab==="profile"?" active":""}`} onClick={()=>setTab("profile")}>
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M20 21v-2a4 4 0 00-4-4H8a4 4 0 00-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>
          <span>{t("profile")}</span>
        </button>
      </nav>

      {/* ── PLAYING PROMPT ── */}
      {paletteOpen && (
        <CommandPalette onClose={() => setPaletteOpen(false)} formatGame={formatGame}
          onPickGame={g => setSelected(g)} actions={paletteActions}
          suggestions={trendingGames.length ? trendingGames : topGames} />
      )}
      {showOnboarding && user && (
        <Onboarding games={onboardingPool} onRate={quickRate} onClose={closeOnboarding} username={profileUsername} />
      )}

      {nlBanner && user && !selected && !showOnboarding && !showAuth && <NewsletterBanner onAnswer={answerNewsletter} />}

      {showPlayingPrompt && user && !showOnboarding && (
        <div style={{ position:"fixed", bottom:86, left:"50%", transform:"translateX(-50%)", zIndex:500, animation:"fadeUp .4s cubic-bezier(.34,1.2,.64,1)" }}>
          <div style={{ display:"flex", alignItems:"center", gap:10, background:"rgba(14,11,22,.92)", border:"1px solid rgba(255,107,53,.2)", borderRadius:100, padding:"10px 10px 10px 14px", boxShadow:"0 8px 40px rgba(0,0,0,.6), 0 0 0 1px rgba(255,255,255,.04) inset", whiteSpace:"nowrap" }}>
            <svg width="18" height="18" viewBox="0 0 18 18" fill="none" xmlns="http://www.w3.org/2000/svg" style={{ flexShrink:0 }}>
              {/* Base */}
              <rect x="2" y="12" width="14" height="4" rx="2" fill="rgba(255,107,53,.45)"/>
              <rect x="5" y="13.5" width="8" height="1.5" rx=".75" fill="rgba(255,107,53,.25)"/>
              {/* Animated stick */}
              <g style={{ transformOrigin:"9px 12px", animation:"joystickTilt 1.4s ease-in-out infinite" }}>
                <rect x="8" y="5" width="2" height="7" rx="1" fill="rgba(255,107,53,.85)"/>
                <circle cx="9" cy="4.5" r="2.8" fill="#ff6b35"/>
                <circle cx="8.2" cy="3.8" r=".9" fill="rgba(255,255,255,.35)"/>
              </g>
            </svg>
            <span style={{ fontSize:12, color:"rgba(255,255,255,.55)", fontFamily:"var(--f-ui)", fontWeight:600 }}>Tu joues à quoi en ce moment ?</span>
            <button onClick={()=>{ setTab("explore"); setShowPlayingPrompt(false); }}
              style={{ background:"rgba(255,107,53,.12)", border:"1px solid rgba(255,107,53,.25)", borderRadius:100, color:"#ff6b35", cursor:"pointer", fontSize:11, padding:"5px 14px", fontFamily:"var(--f-ui)", fontWeight:700 }}>
              Ajouter →
            </button>
            <button onClick={()=>setShowPlayingPrompt(false)}
              style={{ background:"none", border:"none", color:"rgba(255,255,255,.2)", cursor:"pointer", fontSize:13, padding:"2px 6px", lineHeight:1 }}>
              ✕
            </button>
          </div>
        </div>
      )}

      {showAuth && <AuthModal initialMode={authMode} onSignedUp={()=>{ signedUpRef.current = true; }} onClose={()=>{ setShowAuth(false); setAuthMode("login"); if (rateIntent) { setRateIntent(null); if (!signedUpRef.current) clearPendingRate(); } }} onSuccess={u=>{ setUser(u); setShowAuth(false); setAuthMode("login"); if (rateIntent) { clearPendingRate(); setScrollToReview(true); setRateIntent(null); } }} t={t}/>}
      {showResetPw && <ResetPasswordModal onClose={()=>setShowResetPw(false)} t={t}/>}
      {legalModal && <LegalModal type={legalModal} onClose={()=>setLegalModal(null)}/>}
      {showSettings && user && <SettingsModal user={user} profileUsername={profileUsername} setProfileUsername={setProfileUsername} profileAvatar={profileAvatar} setProfileAvatar={setProfileAvatar} onClose={()=>setShowSettings(false)} onDeleteAccount={()=>{ setUser(null); setUserRatings({}); setUserStatus({}); setWishlistGames([]); }} userRatings={userRatings} userStatus={userStatus} t={t}/>}
      {publicProfile && (
        <PublicProfile
          username={publicProfile}
          onClose={()=>{ setPublicProfile(null); const p=new URLSearchParams(window.location.search); p.delete('user'); window.history.replaceState({},'',`?${p.toString()}`); }}
          onGameClick={g=>{ setPublicProfile(null); setSelected(g); }}
          currentUser={user}
          currentUserDisplay={profileUsername}
          t={t}
        />
      )}
    </div>
  );
}
