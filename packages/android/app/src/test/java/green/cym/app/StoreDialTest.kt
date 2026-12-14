package green.cym.app

import org.junit.Assert.*
import org.junit.Test

class StoreDialTest {
    @Test fun opensDialerOnlyForUserSelectedStoreNumbers() {
        assertEquals("01012345678", storeDialNumber("https://cym.green/", "tel:010-12345678", true))
        assertNull(storeDialNumber("https://other.example/", "tel:01012345678", true))
        assertNull(storeDialNumber("https://cym.green/", "tel:01012345678", false))
        assertNull(storeDialNumber("https://cym.green/", "tel:*123%23", true))
    }
}
