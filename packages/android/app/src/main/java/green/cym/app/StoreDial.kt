package green.cym.app

internal fun storeDialNumber(origin: String, link: String, gesture: Boolean): String? {
    if (!gesture || !InvitePolicy.isTrusted(origin) || !link.startsWith("tel:")) return null
    val number = link.removePrefix("tel:").replace(Regex("[- ()]"), "")
    return number.takeIf { it.matches(Regex("[+]?[0-9]{5,20}")) }
}
