//! web_cao : le serveur de WEB_CAO (voir `web_cao::demarrage`).

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    // le processus isolé qui exécute un modèle IBIS-AMI pour le serveur (voir `ami_isole`)
    if args.first().map(String::as_str) == Some(web_cao::ami_isole::OPTION_TRAVAILLEUR) {
        std::process::exit(web_cao::ami_isole::travailleur());
    }
    std::process::exit(web_cao::demarrage::lancer(&args));
}
